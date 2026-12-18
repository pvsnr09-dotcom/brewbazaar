import { z } from "zod";
import {
  GRIND_VALUES,
  type GrindValue,
  type ProductTypeValue,
} from "@/lib/labels";

/**
 * Cart-line rules (CLAUDE.md "Domain rules"). Pure so they're unit-tested; src/server/cart.ts and
 * src/server/checkout.ts apply them to rows read from the database.
 */

/** Upper bound for one request, before the stock check (keeps silly values out early). */
export const MAX_QUANTITY_PER_REQUEST = 99;

export type GrindIssue = "grind_required" | "grind_not_allowed";
export type QuantityIssue =
  "invalid_quantity" | "out_of_stock" | "exceeds_stock";

/** Coffee lines need a grind; tea lines must not have one. */
export function grindIssue(
  type: ProductTypeValue,
  grind: GrindValue | null | undefined,
): GrindIssue | null {
  if (type === "COFFEE" && !grind) return "grind_required";
  if (type === "TEA" && grind) return "grind_not_allowed";
  return null;
}

/** Quantity must be a whole number from 1 to the available stock. */
export function quantityIssue(
  quantity: number,
  stock: number,
): QuantityIssue | null {
  if (!Number.isInteger(quantity) || quantity < 1) return "invalid_quantity";
  if (stock <= 0) return "out_of_stock";
  if (quantity > stock) return "exceeds_stock";
  return null;
}

export const GRIND_MESSAGES: Record<GrindIssue, string> = {
  grind_required: "Choose a grind for this coffee.",
  grind_not_allowed: "Tea doesn't take a grind.",
};

export function quantityMessage(
  issue: QuantityIssue,
  stock: number,
  inCart = 0,
): string {
  if (issue === "invalid_quantity") return "Choose a quantity of at least 1.";
  if (issue === "out_of_stock") return "This pack is out of stock.";
  return inCart > 0
    ? `Only ${stock} left, and you already have ${inCart} in your cart.`
    : `Only ${stock} left.`;
}

/** What a cart line needs fixing before checkout, if anything (shown as a warning on /cart). */
export type LineProblem =
  | { kind: "unavailable" }
  | { kind: "out_of_stock" }
  | { kind: "low_stock"; available: number };

export function lineProblem(line: {
  isActive: boolean;
  quantity: number;
  stock: number;
}): LineProblem | null {
  if (!line.isActive) return { kind: "unavailable" };
  if (line.stock <= 0) return { kind: "out_of_stock" };
  if (line.quantity > line.stock)
    return { kind: "low_stock", available: line.stock };
  return null;
}

export function lineProblemMessage(problem: LineProblem): string {
  if (problem.kind === "unavailable")
    return "No longer available. Remove it to check out.";
  if (problem.kind === "out_of_stock")
    return "Out of stock now. Remove it to check out.";
  return `Only ${problem.available} left now. Lower the quantity to check out.`;
}

/** Sum of unit price × quantity, in paise. */
export function cartSubtotalPaise(
  lines: readonly { unitPricePaise: number; quantity: number }[],
): number {
  return lines.reduce(
    (sum, line) => sum + line.unitPricePaise * line.quantity,
    0,
  );
}

const quantity = z
  .number({ error: "Choose a quantity." })
  .int("Choose a whole number.")
  .min(1, "Choose a quantity of at least 1.")
  .max(MAX_QUANTITY_PER_REQUEST, `Choose at most ${MAX_QUANTITY_PER_REQUEST}.`);

/** POST /api/cart/items. The server re-reads the product to apply the grind and stock rules. */
export const addToCartSchema = z.object({
  variantId: z
    .string({ error: "Choose a pack size." })
    .regex(/^[a-z0-9]{10,40}$/, "Choose a pack size."),
  grind: z.enum(GRIND_VALUES).nullable().optional().default(null),
  quantity: quantity.optional().default(1),
});

/** PATCH /api/cart/items/[id]. */
export const updateCartItemSchema = z.object({ quantity });

export type AddToCartInput = z.output<typeof addToCartSchema>;
