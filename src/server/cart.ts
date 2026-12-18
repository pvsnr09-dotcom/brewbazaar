import { Prisma } from "@prisma/client";
import {
  type AddToCartInput,
  cartSubtotalPaise,
  GRIND_MESSAGES,
  grindIssue,
  type LineProblem,
  lineProblem,
  quantityIssue,
  quantityMessage,
} from "@/lib/cart-rules";
import { db } from "@/lib/db";
import type { GrindValue, ProductTypeValue } from "@/lib/labels";

/**
 * The cart, one per user, stored in the database (PLAN.md Phase 4). Every function takes the
 * user id of an already-validated session: callers check the session first, and every query is
 * scoped to that user's cart, so one user can never read or change another user's lines.
 * Prices always come from the database.
 */

export type CartLine = {
  id: string;
  variantId: string;
  slug: string;
  productName: string;
  productType: ProductTypeValue;
  imageUrl: string;
  sizeGrams: number;
  grind: GrindValue | null;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  stock: number;
  isActive: boolean;
  problem: LineProblem | null;
};

export type CartView = {
  lines: CartLine[];
  subtotalPaise: number;
  itemCount: number;
  hasProblems: boolean;
};

export type CartError = {
  ok: false;
  status: 400 | 404;
  error: string;
  message: string;
};

const LINE_SELECT = {
  id: true,
  grind: true,
  quantity: true,
  variant: {
    select: {
      id: true,
      sizeGrams: true,
      pricePaise: true,
      stock: true,
      product: {
        select: {
          slug: true,
          name: true,
          type: true,
          imageUrl: true,
          isActive: true,
        },
      },
    },
  },
} satisfies Prisma.CartItemSelect;

type LineRow = Prisma.CartItemGetPayload<{ select: typeof LINE_SELECT }>;

function toLine(row: LineRow): CartLine {
  const { variant } = row;
  const line = {
    id: row.id,
    variantId: variant.id,
    slug: variant.product.slug,
    productName: variant.product.name,
    productType: variant.product.type,
    imageUrl: variant.product.imageUrl,
    sizeGrams: variant.sizeGrams,
    grind: row.grind,
    unitPricePaise: variant.pricePaise,
    quantity: row.quantity,
    lineTotalPaise: variant.pricePaise * row.quantity,
    stock: variant.stock,
    isActive: variant.product.isActive,
  };
  return { ...line, problem: lineProblem(line) };
}

const EMPTY: CartView = {
  lines: [],
  subtotalPaise: 0,
  itemCount: 0,
  hasProblems: false,
};

export async function getCart(userId: string): Promise<CartView> {
  const rows = await db.cartItem.findMany({
    where: { cart: { userId } },
    select: LINE_SELECT,
    // Stable order: product name, then 100 g before 250 g.
    orderBy: [
      { variant: { product: { name: "asc" } } },
      { variant: { sizeGrams: "asc" } },
      { id: "asc" },
    ],
  });
  if (rows.length === 0) return EMPTY;
  const lines = rows.map(toLine);
  return {
    lines,
    subtotalPaise: cartSubtotalPaise(lines),
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    hasProblems: lines.some((line) => line.problem !== null),
  };
}

/** Total quantity in the cart (header badge). */
export async function getCartCount(userId: string): Promise<number> {
  const result = await db.cartItem.aggregate({
    where: { cart: { userId } },
    _sum: { quantity: true },
  });
  return result._sum.quantity ?? 0;
}

const NOT_FOUND: CartError = {
  ok: false,
  status: 404,
  error: "not_found",
  message: "That product isn't available.",
};

function badRequest(error: string, message: string): CartError {
  return { ok: false, status: 400, error, message };
}

/**
 * Adds a pack (with its grind) to the cart. An identical line (same pack, same grind) is merged
 * by adding the quantities. Rejects: unknown pack or hidden product (404), coffee without a
 * grind or tea with one (400), and a total above the stock (400).
 */
export async function addToCart(
  userId: string,
  input: AddToCartInput,
): Promise<{ ok: true; line: CartLine } | CartError> {
  const variant = await db.productVariant.findUnique({
    where: { id: input.variantId },
    select: {
      id: true,
      stock: true,
      product: { select: { type: true, isActive: true } },
    },
  });
  if (!variant || !variant.product.isActive) return NOT_FOUND;

  const grind = input.grind ?? null;
  const badGrind = grindIssue(variant.product.type, grind);
  if (badGrind) return badRequest(badGrind, GRIND_MESSAGES[badGrind]);

  const cart = await db.cart.upsert({
    where: { userId },
    create: { userId },
    update: {},
    select: { id: true },
  });

  // Up to two attempts: a concurrent add of the same line can win the race to create it, and
  // then this request merges into it instead.
  for (let attempt = 0; ; attempt++) {
    const existing = await db.cartItem.findFirst({
      where: { cartId: cart.id, variantId: variant.id, grind },
      select: { id: true, quantity: true },
    });
    const inCart = existing?.quantity ?? 0;
    const total = inCart + input.quantity;
    const issue = quantityIssue(total, variant.stock);
    if (issue)
      return badRequest(issue, quantityMessage(issue, variant.stock, inCart));

    try {
      const row = existing
        ? await db.cartItem.update({
            where: { id: existing.id },
            data: { quantity: total },
            select: LINE_SELECT,
          })
        : await db.cartItem.create({
            data: {
              cartId: cart.id,
              variantId: variant.id,
              grind,
              quantity: total,
            },
            select: LINE_SELECT,
          });
      return { ok: true, line: toLine(row) };
    } catch (error) {
      const duplicate =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002";
      if (!duplicate || attempt >= 1) throw error;
    }
  }
}

/** Sets a line's quantity (1..stock). Lines outside the user's cart are "not found". */
export async function updateCartItem(
  userId: string,
  itemId: string,
  quantity: number,
): Promise<{ ok: true; line: CartLine } | CartError> {
  const item = await db.cartItem.findFirst({
    where: { id: itemId, cart: { userId } },
    select: { id: true, variant: { select: { stock: true } } },
  });
  if (!item) return { ...NOT_FOUND, message: "That item isn't in your cart." };

  const issue = quantityIssue(quantity, item.variant.stock);
  if (issue)
    return badRequest(issue, quantityMessage(issue, item.variant.stock));

  const row = await db.cartItem.update({
    where: { id: item.id },
    data: { quantity },
    select: LINE_SELECT,
  });
  return { ok: true, line: toLine(row) };
}

export async function removeCartItem(
  userId: string,
  itemId: string,
): Promise<{ ok: true } | CartError> {
  const { count } = await db.cartItem.deleteMany({
    where: { id: itemId, cart: { userId } },
  });
  return count > 0
    ? { ok: true }
    : { ...NOT_FOUND, message: "That item isn't in your cart." };
}
