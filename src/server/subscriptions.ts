import { Prisma } from "@prisma/client";
import { GRIND_MESSAGES, grindIssue } from "@/lib/cart-rules";
import { db } from "@/lib/db";
import {
  mockCharge,
  mockPaymentRef,
  USE_TEST_CARD_MESSAGE,
} from "@/lib/payment";
import {
  nextRunAfter,
  ORDER_PLACED,
  SKIPPED_OUT_OF_STOCK,
  SKIPPED_PRICE_CHECK,
  type SubscribeInput,
  subscribeSchema,
  subscriptionOrderKey,
} from "@/lib/subscriptions";
import { PRICE_BLOCKED_MESSAGE, type PriceViolation } from "@/lib/price-rules";
import { fieldErrors } from "@/lib/validation/auth";
import {
  type Allocation,
  allocateStock,
  recordAllocations,
} from "@/server/batches";
import { priceGuard, recordPriceAlerts } from "@/server/price-guard";

/**
 * Monthly subscriptions (PLAN.md 7e, decision 6).
 *
 * - Subscribing charges the test card once and places the first order straight away, in the same
 *   kind of transaction as checkout: a PAID order with snapshot lines and a conditional stock
 *   UPDATE (`stock >= quantity`). If stock is short, nothing is created.
 * - The daily cron (`runDueSubscriptions`) places one PAID order per due subscription with the
 *   idempotency key `sub:<id>:<YYYY-MM>`, so running it twice in a month creates one order.
 * - Out of stock, or the product is hidden: the month is skipped ("Skipped: out of stock"), stock
 *   is not touched, and the next run is a month later.
 * - `now` is a parameter everywhere so the schedule is testable.
 */

type Tx = Prisma.TransactionClient;
const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

const VARIANT_SELECT = {
  id: true,
  sizeGrams: true,
  pricePaise: true,
  stock: true,
  product: {
    select: { slug: true, name: true, type: true, isActive: true },
  },
} satisfies Prisma.ProductVariantSelect;

type VariantRow = Prisma.ProductVariantGetPayload<{
  select: typeof VARIANT_SELECT;
}>;

type Address = {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  pincode: string;
};

export type SubscribeResult =
  | {
      ok: true;
      subscriptionId: string;
      orderId: string | null;
      replayed: boolean;
      slugs: string[];
    }
  | {
      ok: false;
      status: 400;
      error: "invalid_input";
      fieldErrors: Record<string, string>;
    }
  | { ok: false; status: 402; error: "card_declined"; message: string }
  | { ok: false; status: 404; error: "not_found"; message: string }
  | {
      ok: false;
      status: 409;
      error: "out_of_stock" | "unavailable" | "price_blocked";
      message: string;
    };

type SubscribeFailure = Exclude<SubscribeResult, { ok: true }>;

class SubscribeAbort extends Error {
  constructor(
    readonly result: SubscribeFailure,
    readonly violations: PriceViolation[] = [],
  ) {
    super(result.error);
  }
}

const NOT_FOUND: SubscribeFailure = {
  ok: false,
  status: 404,
  error: "not_found",
  message: "That pack isn't sold here.",
};

function orderCreate(
  userId: string,
  subscriptionId: string,
  period: Date,
  variant: VariantRow,
  grind: SubscribeInput["grind"],
  quantity: number,
  address: Address,
  unitPricePaise: number,
): Prisma.OrderUncheckedCreateInput {
  return {
    userId,
    status: "PAID",
    totalPaise: unitPricePaise * quantity,
    fullName: address.fullName,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2 ?? null,
    city: address.city,
    state: address.state,
    pincode: address.pincode,
    paymentRef: mockPaymentRef("approved"),
    idempotencyKey: subscriptionOrderKey(subscriptionId, period),
    statusEvents: { create: [{ status: "PLACED", byUserId: null }] },
    items: {
      create: [
        {
          variantId: variant.id,
          productName: variant.product.name,
          sizeGrams: variant.sizeGrams,
          grind,
          unitPricePaise,
          quantity,
        },
      ],
    },
  };
}

/** FEFO stock for one line: null (and no change) if the pack is short. */
async function takeStock(
  tx: Tx,
  variantId: string,
  quantity: number,
  now: Date,
): Promise<Allocation[] | null> {
  const taken = await allocateStock(tx, [{ variantId, quantity }], now);
  return taken.ok ? taken.allocations : null;
}

/** Links the order's single line to the batches its units came from. */
async function linkBatches(tx: Tx, orderId: string, allocations: Allocation[]) {
  const item = await tx.orderItem.findFirstOrThrow({
    where: { orderId },
    select: { id: true },
  });
  await recordAllocations(tx, [item.id], allocations);
}

function outOfStock(variant: VariantRow): SubscribeFailure {
  return {
    ok: false,
    status: 409,
    error: "out_of_stock",
    message:
      variant.stock > 0
        ? `Only ${variant.stock} of ${variant.product.name} (${variant.sizeGrams} g) left. Nothing was charged.`
        : `${variant.product.name} (${variant.sizeGrams} g) is out of stock. Nothing was charged.`,
  };
}

/** Start a monthly subscription and place its first order now. */
export async function subscribe(
  userId: string,
  body: unknown,
  { now = () => new Date() }: { now?: () => Date } = {},
): Promise<SubscribeResult> {
  const parsed = subscribeSchema(now).safeParse(body ?? {});
  if (!parsed.success)
    return {
      ok: false,
      status: 400,
      error: "invalid_input",
      fieldErrors: fieldErrors(parsed.error),
    };
  const input = parsed.data;

  const outcome = mockCharge(input.cardNumber);
  if (outcome === "not_test_card")
    return {
      ok: false,
      status: 400,
      error: "invalid_input",
      fieldErrors: { cardNumber: USE_TEST_CARD_MESSAGE },
    };
  if (outcome === "declined")
    return {
      ok: false,
      status: 402,
      error: "card_declined",
      message:
        "Your card was declined. Nothing was charged and no subscription was set up. Try another card.",
    };

  const startedAt = now();
  try {
    return await db.$transaction(async (tx) => {
      // Lock the user: a double submit runs one after the other, and the second finds the
      // subscription the first one created (one ACTIVE subscription per pack and grind).
      await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${userId} FOR UPDATE`;

      const variant = await tx.productVariant.findUnique({
        where: { id: input.variantId },
        select: VARIANT_SELECT,
      });
      if (!variant || !variant.product.isActive)
        throw new SubscribeAbort(NOT_FOUND);
      const issue = grindIssue(variant.product.type, input.grind);
      if (issue)
        throw new SubscribeAbort({
          ok: false,
          status: 400,
          error: "invalid_input",
          fieldErrors: { grind: GRIND_MESSAGES[issue] },
        });

      const existing = await tx.subscription.findFirst({
        where: {
          userId,
          variantId: variant.id,
          grind: input.grind,
          status: "ACTIVE",
        },
        select: { id: true },
      });
      if (existing)
        return {
          ok: true as const,
          subscriptionId: existing.id,
          orderId: null,
          replayed: true,
          slugs: [],
        };

      if (variant.stock < input.quantity)
        throw new SubscribeAbort(outOfStock(variant));
      const guard = await priceGuard(
        tx,
        [{ variantId: variant.id, quantity: input.quantity }],
        { now: startedAt },
      );
      if (!guard.ok)
        throw new SubscribeAbort(
          {
            ok: false,
            status: 409,
            error: "price_blocked",
            message: PRICE_BLOCKED_MESSAGE,
          },
          guard.violations,
        );

      const subscription = await tx.subscription.create({
        data: {
          userId,
          variantId: variant.id,
          grind: input.grind,
          quantity: input.quantity,
          fullName: input.fullName,
          phone: input.phone,
          line1: input.line1,
          line2: input.line2 ?? null,
          city: input.city,
          state: input.state,
          pincode: input.pincode,
          createdAt: startedAt,
          lastRunAt: startedAt,
          lastResult: ORDER_PLACED,
          nextRunAt: nextRunAfter(startedAt, startedAt),
        },
        select: { id: true },
      });
      const taken = await takeStock(tx, variant.id, input.quantity, startedAt);
      if (!taken) throw new SubscribeAbort(outOfStock(variant));
      const order = await tx.order.create({
        data: orderCreate(
          userId,
          subscription.id,
          startedAt,
          variant,
          input.grind,
          input.quantity,
          input,
          guard.lines[0]?.unitPricePaise ?? variant.pricePaise,
        ),
        select: { id: true },
      });
      await linkBatches(tx, order.id, taken);

      return {
        ok: true as const,
        subscriptionId: subscription.id,
        orderId: order.id,
        replayed: false,
        slugs: [variant.product.slug],
      };
    }, TX_OPTIONS);
  } catch (error) {
    if (error instanceof SubscribeAbort) {
      await recordPriceAlerts(error.violations, "subscription");
      return error.result;
    }
    throw error;
  }
}

export type SubscriptionSummary = {
  id: string;
  productName: string;
  slug: string;
  sizeGrams: number;
  grind: SubscribeInput["grind"];
  quantity: number;
  pricePaise: number;
  nextRunAt: Date;
  lastRunAt: Date | null;
  lastResult: string | null;
};

/** The signed-in user's ACTIVE subscriptions (never anyone else's), newest first. */
export async function listActiveSubscriptions(
  userId: string,
): Promise<SubscriptionSummary[]> {
  const rows = await db.subscription.findMany({
    where: { userId, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      grind: true,
      quantity: true,
      nextRunAt: true,
      lastRunAt: true,
      lastResult: true,
      variant: {
        select: {
          sizeGrams: true,
          pricePaise: true,
          product: { select: { name: true, slug: true } },
        },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    productName: row.variant.product.name,
    slug: row.variant.product.slug,
    sizeGrams: row.variant.sizeGrams,
    grind: row.grind,
    quantity: row.quantity,
    pricePaise: row.variant.pricePaise,
    nextRunAt: row.nextRunAt,
    lastRunAt: row.lastRunAt,
    lastResult: row.lastResult,
  }));
}

/**
 * Cancel one of the user's own subscriptions. Someone else's id answers not_found, the same as an
 * id that doesn't exist. Cancelling twice is fine.
 */
export async function cancelSubscription(
  userId: string,
  subscriptionId: string,
): Promise<{ ok: true } | { ok: false; error: "not_found" }> {
  const { count } = await db.subscription.updateMany({
    where: { id: subscriptionId, userId },
    data: { status: "CANCELLED" },
  });
  return count === 1 ? { ok: true } : { ok: false, error: "not_found" };
}

export type RunOutcome =
  | { subscriptionId: string; result: "ordered"; orderId: string; slug: string }
  | { subscriptionId: string; result: "skipped" }
  | { subscriptionId: string; result: "not_due" };

/** How many due subscriptions one cron call handles (the rest are picked up the next day). */
export const CRON_BATCH = 100;

/** One due subscription, in its own transaction, with its row locked. */
async function runOne(id: string, now: Date): Promise<RunOutcome> {
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "subscription"
      WHERE "id" = ${id} AND "status" = 'ACTIVE' AND "next_run_at" <= ${now}
      FOR UPDATE`;
    // Another run got here first (and moved next_run_at on), or it was cancelled meanwhile.
    if (locked.length === 0)
      return { subscriptionId: id, result: "not_due" as const };

    const sub = await tx.subscription.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        userId: true,
        grind: true,
        quantity: true,
        fullName: true,
        phone: true,
        line1: true,
        line2: true,
        city: true,
        state: true,
        pincode: true,
        nextRunAt: true,
        createdAt: true,
        variant: { select: VARIANT_SELECT },
      },
    });
    const period = sub.nextRunAt;
    const nextRunAt = nextRunAfter(sub.createdAt, now);
    const skip = async () => {
      await tx.subscription.update({
        where: { id },
        data: { lastRunAt: now, lastResult: SKIPPED_OUT_OF_STOCK, nextRunAt },
      });
      return { subscriptionId: id, result: "skipped" as const };
    };

    const { variant } = sub;
    if (
      !variant.product.isActive ||
      grindIssue(variant.product.type, sub.grind) !== null ||
      variant.stock < sub.quantity
    )
      return skip();

    // The unique key is the backstop: this month's order exists already → nothing new.
    const key = subscriptionOrderKey(id, period);
    const already = await tx.order.findUnique({
      where: { idempotencyKey: key },
      select: { id: true },
    });
    if (already) {
      await tx.subscription.update({
        where: { id },
        data: { nextRunAt },
      });
      return { subscriptionId: id, result: "not_due" as const };
    }

    // The wrong-price guard has the final say: blocked → alert, skip the month, no stock change.
    const guard = await priceGuard(
      tx,
      [{ variantId: variant.id, quantity: sub.quantity }],
      { now },
    );
    if (!guard.ok) {
      await recordPriceAlerts(guard.violations, "subscription", tx);
      await tx.subscription.update({
        where: { id },
        data: { lastRunAt: now, lastResult: SKIPPED_PRICE_CHECK, nextRunAt },
      });
      return { subscriptionId: id, result: "skipped" as const };
    }

    // Stock first: if the pack is short, the UPDATE changes nothing and the month is skipped.
    const taken = await takeStock(tx, variant.id, sub.quantity, now);
    if (!taken) return skip();
    const order = await tx.order.create({
      data: orderCreate(
        sub.userId,
        id,
        period,
        variant,
        sub.grind,
        sub.quantity,
        sub,
        guard.lines[0]?.unitPricePaise ?? variant.pricePaise,
      ),
      select: { id: true },
    });
    await linkBatches(tx, order.id, taken);
    await tx.subscription.update({
      where: { id },
      data: { lastRunAt: now, lastResult: ORDER_PLACED, nextRunAt },
    });
    return {
      subscriptionId: id,
      result: "ordered" as const,
      orderId: order.id,
      slug: variant.product.slug,
    };
  }, TX_OPTIONS);
}

export type CronSummary = {
  due: number;
  ordered: number;
  skipped: number;
  failed: number;
  slugs: string[];
};

/** The daily cron: every ACTIVE subscription whose next run is due at `now`. */
export async function runDueSubscriptions(now: Date): Promise<CronSummary> {
  const due = await db.subscription.findMany({
    where: { status: "ACTIVE", nextRunAt: { lte: now } },
    orderBy: { nextRunAt: "asc" },
    take: CRON_BATCH,
    select: { id: true },
  });
  const summary: CronSummary = {
    due: due.length,
    ordered: 0,
    skipped: 0,
    failed: 0,
    slugs: [],
  };
  for (const { id } of due) {
    try {
      const outcome = await runOne(id, now);
      if (outcome.result === "ordered") {
        summary.ordered += 1;
        if (!summary.slugs.includes(outcome.slug))
          summary.slugs.push(outcome.slug);
      } else if (outcome.result === "skipped") summary.skipped += 1;
    } catch (error) {
      // A concurrent run inserted this month's order first: that's the one order.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        continue;
      summary.failed += 1;
      console.error(
        "subscription run failed",
        id,
        error instanceof Error ? error.name : "unknown",
      );
    }
  }
  return summary;
}
