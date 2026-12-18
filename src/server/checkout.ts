import { Prisma } from "@prisma/client";
import { grindIssue } from "@/lib/cart-rules";
import { db } from "@/lib/db";
import {
  mockCharge,
  mockPaymentRef,
  USE_TEST_CARD_MESSAGE,
} from "@/lib/payment";
import {
  PRICE_BLOCKED_MESSAGE,
  type PriceViolation,
  priceViolations,
} from "@/lib/price-rules";
import { fieldErrors } from "@/lib/validation/auth";
import { type CheckoutInput, checkoutSchema } from "@/lib/validation/checkout";
import { allocateStock, recordAllocations } from "@/server/batches";
import { evaluateCoupon } from "@/server/coupons";
import { priceGuard, recordPriceAlerts } from "@/server/price-guard";

/**
 * Checkout with the mock card (PLAN.md Phase 4, decision 3: synchronous, no PENDING state).
 *
 * - Prices are re-read from the database; nothing the client sends about prices is used.
 * - A paid order, its snapshot lines, the emptied cart and the stock decrements happen in ONE
 *   transaction. Stock is decremented with a conditional UPDATE (`stock >= quantity`) per pack;
 *   if any pack is short, the whole transaction rolls back and nothing changes.
 * - The idempotency key (one per checkout attempt) is unique in the database: repeating a request
 *   with the same key returns the order it already created, so a double submit creates one order.
 * - A declined card records a FAILED order (with its lines) and leaves stock and cart unchanged.
 * - Card details only decide the mock outcome. They're never stored, logged or returned.
 */

export type CheckoutItemProblem = {
  productName: string;
  sizeGrams: number;
  available: number;
};

export type CheckoutResult =
  | {
      ok: true;
      status: "PAID";
      orderId: string;
      replayed: boolean;
      /** Products whose stock changed, so their caches can be expired. */
      slugs: string[];
    }
  | {
      ok: false;
      status: 402;
      error: "card_declined";
      orderId: string;
      message: string;
    }
  | {
      ok: false;
      status: 400;
      error: "invalid_input";
      fieldErrors: Record<string, string>;
    }
  | { ok: false; status: 400; error: "empty_cart"; message: string }
  | {
      ok: false;
      status: 409;
      error: "out_of_stock" | "unavailable";
      message: string;
      items: CheckoutItemProblem[];
    }
  | { ok: false; status: 409; error: "already_submitted"; message: string }
  | { ok: false; status: 409; error: "price_blocked"; message: string }
  | { ok: false; status: 409; error: "coupon_invalid"; message: string };

type Failure = Exclude<CheckoutResult, { ok: true }>;

const DECLINED_MESSAGE =
  "Your card was declined. Nothing was charged and your cart is unchanged. Try another card.";
const EMPTY_CART: Failure = {
  ok: false,
  status: 400,
  error: "empty_cart",
  message: "Your cart is empty. Add something before checking out.",
};

/** Thrown inside the transaction to roll it back with a specific result. */
class CheckoutAbort extends Error {
  constructor(
    readonly result: Failure,
    readonly violations: PriceViolation[] = [],
  ) {
    super(result.error);
  }
}

type Priced = {
  prices: Map<string, number>;
  couponCode: string | null;
  discountPaise: number;
};

/**
 * Prices from the DB, the cart's coupon re-validated on those prices, then the wrong-price
 * guard (with the coupon's discount) has the final say. Blocked → abort, nothing changes.
 */
async function guardPrices(
  client: Tx | typeof db,
  rows: CartRow[],
  now: Date,
  couponCode: string | null,
): Promise<Priced> {
  const guard = await priceGuard(
    client,
    rows.map((row) => ({ variantId: row.variant.id, quantity: row.quantity })),
    { now },
  );
  if (!guard.ok)
    throw new CheckoutAbort(
      {
        ok: false,
        status: 409,
        error: "price_blocked",
        message: PRICE_BLOCKED_MESSAGE,
      },
      guard.violations,
    );
  let discountPaise = 0;
  if (couponCode) {
    const coupon = await evaluateCoupon(client, couponCode, guard.totalPaise);
    if (!coupon.ok)
      throw new CheckoutAbort({
        ok: false,
        status: 409,
        error: "coupon_invalid",
        message: `${coupon.message}. Remove it from your cart and try again.`,
      });
    discountPaise = coupon.discountPaise;
    const violations = priceViolations(guard.lines, discountPaise);
    if (violations.length > 0)
      throw new CheckoutAbort(
        {
          ok: false,
          status: 409,
          error: "price_blocked",
          message: PRICE_BLOCKED_MESSAGE,
        },
        violations,
      );
  }
  return {
    prices: new Map(guard.lines.map((l) => [l.variantId, l.unitPricePaise])),
    couponCode: discountPaise > 0 || couponCode ? couponCode : null,
    discountPaise,
  };
}

const CART_LINE_SELECT = {
  grind: true,
  quantity: true,
  variant: {
    select: {
      id: true,
      sizeGrams: true,
      pricePaise: true,
      stock: true,
      product: {
        select: { slug: true, name: true, type: true, isActive: true },
      },
    },
  },
} satisfies Prisma.CartItemSelect;

type CartRow = Prisma.CartItemGetPayload<{ select: typeof CART_LINE_SELECT }>;
type Tx = Prisma.TransactionClient;

function listNames(items: CheckoutItemProblem[]): string {
  return items.map((i) => `${i.productName} (${i.sizeGrams} g)`).join(", ");
}

function outOfStock(items: CheckoutItemProblem[]): Failure {
  const detail = items
    .map((i) =>
      i.available > 0
        ? `${i.productName} (${i.sizeGrams} g): only ${i.available} left`
        : `${i.productName} (${i.sizeGrams} g): out of stock`,
    )
    .join("; ");
  return {
    ok: false,
    status: 409,
    error: "out_of_stock",
    message: `Not enough stock for ${detail}. Nothing was charged; update your cart and try again.`,
    items,
  };
}

/** Quantity per pack: two lines of the same pack (different grinds) draw on the same stock. */
function quantitiesByVariant(rows: CartRow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows)
    totals.set(
      row.variant.id,
      (totals.get(row.variant.id) ?? 0) + row.quantity,
    );
  return totals;
}

/** Empty cart, hidden products, grind rule and a stock pre-check (the final check is the UPDATE). */
function checkLines(rows: CartRow[]): void {
  if (rows.length === 0) throw new CheckoutAbort(EMPTY_CART);

  const unavailable = rows.filter(
    (row) =>
      !row.variant.product.isActive ||
      grindIssue(row.variant.product.type, row.grind) !== null,
  );
  if (unavailable.length > 0) {
    const items = unavailable.map((row) => ({
      productName: row.variant.product.name,
      sizeGrams: row.variant.sizeGrams,
      available: 0,
    }));
    throw new CheckoutAbort({
      ok: false,
      status: 409,
      error: "unavailable",
      message: `${listNames(items)} can't be ordered any more. Remove ${items.length === 1 ? "it" : "them"} from your cart and try again.`,
      items,
    });
  }

  const totals = quantitiesByVariant(rows);
  const stock = new Map(rows.map((row) => [row.variant.id, row.variant.stock]));
  const short = shortItems(
    rows,
    (id) => stock.get(id) ?? 0,
    (id) => (totals.get(id) ?? 0) > (stock.get(id) ?? 0),
  );
  if (short.length > 0) throw new CheckoutAbort(outOfStock(short));
}

/** One entry per pack (not per line) for which `isShort` is true. */
function shortItems(
  rows: CartRow[],
  stockOf: (variantId: string) => number,
  isShort: (variantId: string) => boolean,
): CheckoutItemProblem[] {
  const seen = new Set<string>();
  const items: CheckoutItemProblem[] = [];
  for (const row of rows) {
    const id = row.variant.id;
    if (seen.has(id) || !isShort(id)) continue;
    seen.add(id);
    items.push({
      productName: row.variant.product.name,
      sizeGrams: row.variant.sizeGrams,
      available: Math.max(0, stockOf(id)),
    });
  }
  return items;
}

function orderData(
  userId: string,
  input: CheckoutInput,
  rows: CartRow[],
  status: "PAID" | "FAILED",
  { prices, couponCode, discountPaise }: Priced,
): Prisma.OrderUncheckedCreateInput {
  // Unit prices come from the guard (DB price after any markdown), never from the client.
  const unit = (row: CartRow) =>
    prices.get(row.variant.id) ?? row.variant.pricePaise;
  return {
    userId,
    status,
    totalPaise:
      rows.reduce((sum, row) => sum + unit(row) * row.quantity, 0) -
      discountPaise,
    couponCode,
    discountPaise,
    fullName: input.fullName,
    phone: input.phone,
    line1: input.line1,
    line2: input.line2 ?? null,
    city: input.city,
    state: input.state,
    pincode: input.pincode,
    paymentRef: mockPaymentRef(status === "PAID" ? "approved" : "declined"),
    idempotencyKey: input.idempotencyKey,
    // A paid order's tracking timeline starts at PLACED.
    ...(status === "PAID" && {
      statusEvents: { create: [{ status: "PLACED", byUserId: userId }] },
    }),
    items: {
      create: rows.map((row) => ({
        variantId: row.variant.id,
        productName: row.variant.product.name,
        sizeGrams: row.variant.sizeGrams,
        grind: row.grind,
        unitPricePaise: unit(row),
        quantity: row.quantity,
      })),
    },
  };
}

/** The result for a key that already has an order (a repeat or a concurrent double submit). */
async function replay(
  userId: string,
  idempotencyKey: string,
): Promise<CheckoutResult | null> {
  const order = await db.order.findUnique({
    where: { idempotencyKey },
    select: { id: true, userId: true, status: true },
  });
  if (!order) return null;
  if (order.userId !== userId)
    return {
      ok: false,
      status: 409,
      error: "already_submitted",
      message:
        "This checkout was already submitted. Reload the page and try again.",
    };
  if (order.status === "PAID")
    return {
      ok: true,
      status: "PAID",
      orderId: order.id,
      replayed: true,
      slugs: [],
    };
  return {
    ok: false,
    status: 402,
    error: "card_declined",
    orderId: order.id,
    message: DECLINED_MESSAGE,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

async function readCart(
  client: Tx | typeof db,
  cartId: string,
): Promise<CartRow[]> {
  return client.cartItem.findMany({
    where: { cartId },
    select: CART_LINE_SELECT,
    orderBy: { id: "asc" },
  });
}

async function paidOrder(userId: string, input: CheckoutInput, now: Date) {
  return db.$transaction(
    async (tx) => {
      // Lock this user's cart row: two checkouts of the same cart (two tabs, a double click)
      // run one after the other, and the second finds the cart already empty.
      const carts = await tx.$queryRaw<
        { id: string; coupon_code: string | null }[]
      >`
        SELECT "id", "coupon_code" FROM "cart" WHERE "user_id" = ${userId} FOR UPDATE`;
      const cartId = carts[0]?.id;
      if (!cartId) throw new CheckoutAbort(EMPTY_CART);

      const rows = await readCart(tx, cartId);
      checkLines(rows);
      const priced = await guardPrices(
        tx,
        rows,
        now,
        carts[0]?.coupon_code ?? null,
      );

      // FEFO from unexpired batches, then the unbatched remainder; packs and batches are
      // locked first, so concurrent checkouts queue and stock never goes below zero.
      const taken = await allocateStock(
        tx,
        rows.map((row) => ({
          variantId: row.variant.id,
          quantity: row.quantity,
        })),
        now,
      );
      if (!taken.ok)
        throw new CheckoutAbort(
          outOfStock(
            shortItems(
              rows,
              (id) => taken.available.get(id) ?? 0,
              (id) =>
                (quantitiesByVariant(rows).get(id) ?? 0) >
                (taken.available.get(id) ?? 0),
            ),
          ),
        );

      const order = await tx.order.create({
        data: orderData(userId, input, rows, "PAID", priced),
        select: {
          id: true,
          items: { select: { id: true, variantId: true, grind: true } },
        },
      });
      await tx.cartItem.deleteMany({ where: { cartId } });
      await tx.cart.update({
        where: { id: cartId },
        data: { couponCode: null },
      });
      // Cart lines are unique per (pack, grind), so each maps to exactly one order line.
      const itemIds = rows.map(
        (row) =>
          order.items.find(
            (i) => i.variantId === row.variant.id && i.grind === row.grind,
          )?.id ?? "",
      );
      await recordAllocations(tx, itemIds, taken.allocations);

      return {
        orderId: order.id,
        slugs: [...new Set(rows.map((r) => r.variant.product.slug))],
      };
    },
    // Many shoppers can queue on one popular pack; give them time instead of failing early.
    { maxWait: 10_000, timeout: 20_000 },
  );
}

async function failedOrder(
  userId: string,
  input: CheckoutInput,
  now: Date,
): Promise<string> {
  const cart = await db.cart.findUnique({
    where: { userId },
    select: { id: true, couponCode: true },
  });
  const rows = cart ? await readCart(db, cart.id) : [];
  checkLines(rows);
  const priced = await guardPrices(db, rows, now, cart?.couponCode ?? null);
  const order = await db.order.create({
    data: orderData(userId, input, rows, "FAILED", priced),
    select: { id: true },
  });
  return order.id;
}

export async function placeOrder(
  userId: string,
  body: unknown,
  { now }: { now?: () => Date } = {},
): Promise<CheckoutResult> {
  const parsed = checkoutSchema(now).safeParse(body ?? {});
  if (!parsed.success)
    return {
      ok: false,
      status: 400,
      error: "invalid_input",
      fieldErrors: fieldErrors(parsed.error),
    };
  const input = parsed.data;

  const previous = await replay(userId, input.idempotencyKey);
  if (previous) return previous;

  const outcome = mockCharge(input.cardNumber);
  if (outcome === "not_test_card")
    return {
      ok: false,
      status: 400,
      error: "invalid_input",
      fieldErrors: { cardNumber: USE_TEST_CARD_MESSAGE },
    };

  const at = now ? now() : new Date();
  try {
    if (outcome === "declined") {
      const orderId = await failedOrder(userId, input, at);
      return {
        ok: false,
        status: 402,
        error: "card_declined",
        orderId,
        message: DECLINED_MESSAGE,
      };
    }
    const { orderId, slugs } = await paidOrder(userId, input, at);
    return { ok: true, status: "PAID", orderId, replayed: false, slugs };
  } catch (error) {
    // A concurrent request with the same key finished first: answer with its order. (The
    // second request either hits the unique key or finds the cart already emptied by it.)
    if (
      isUniqueViolation(error) ||
      (error instanceof CheckoutAbort && error.result.error === "empty_cart")
    ) {
      const repeated = await replay(userId, input.idempotencyKey);
      if (repeated) return repeated;
    }
    if (error instanceof CheckoutAbort) {
      await recordPriceAlerts(error.violations, "checkout");
      return error.result;
    }
    throw error;
  }
}
