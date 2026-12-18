/**
 * Wrong-price guard rules (Phase 9.1) and expiry markdowns (Phase 10.1). Pure and Zod-free, so
 * client components may import the constants. The server applies them in `src/server/price-guard.ts`.
 * All money is integer paise.
 */

/** Absolute floor: no pack is ever sold for less than ₹50. */
export const PRICE_FLOOR_PAISE = 5000;
/** An order whose total discount exceeds 70% of its undiscounted subtotal is blocked. */
export const MAX_DISCOUNT_PERCENT = 70;
/** A price change bigger than this (either way) needs the admin's "Confirm" tick. */
export const BIG_CHANGE_PERCENT = 50;

export const PRICE_BLOCKED_MESSAGE =
  "This item can't be bought right now. We've alerted the team.";

export type PriceAlertReason =
  "BELOW_MIN" | "DISCOUNT_OVER_70" | "BELOW_FLOOR" | "AI";

/** Default floor for a new or backfilled pack: 50% of the price, rounded half up. */
export function defaultMinPricePaise(pricePaise: number): number {
  return Math.ceil(pricePaise / 2);
}

/** Expiry markdown for the batch that will be sold next: ≤ 30 days 25%, ≤ 60 days 10%. */
export function markdownPercent(daysToExpiry: number | null): number {
  if (daysToExpiry === null) return 0;
  if (daysToExpiry <= 30) return 25;
  if (daysToExpiry <= 60) return 10;
  return 0;
}

/** Price after a percentage markdown, rounded to the nearest paisa. */
export function applyMarkdown(pricePaise: number, percent: number): number {
  return Math.round((pricePaise * (100 - percent)) / 100);
}

export type PricedLine = {
  variantId: string;
  productName: string;
  sizeGrams: number;
  quantity: number;
  /** The pack's price before any markdown. */
  listPricePaise: number;
  /** The price this order would charge per pack. */
  unitPricePaise: number;
  minPricePaise: number;
};

export type PriceViolation = {
  variantId: string;
  productName: string;
  sizeGrams: number;
  attemptedPricePaise: number;
  reason: Exclude<PriceAlertReason, "AI">;
  detail: string;
};

/** Every reason an order with these lines must not go through (empty = allowed). */
export function priceViolations(
  lines: PricedLine[],
  /** An order-level discount (a coupon) on top of any per-pack markdown. */
  orderDiscountPaise = 0,
): PriceViolation[] {
  const violations: PriceViolation[] = [];
  for (const line of lines) {
    const base = {
      variantId: line.variantId,
      productName: line.productName,
      sizeGrams: line.sizeGrams,
      attemptedPricePaise: line.unitPricePaise,
    };
    if (line.unitPricePaise < PRICE_FLOOR_PAISE)
      violations.push({
        ...base,
        reason: "BELOW_FLOOR",
        detail: `unit ${line.unitPricePaise} < floor ${PRICE_FLOOR_PAISE}`,
      });
    if (line.unitPricePaise < line.minPricePaise)
      violations.push({
        ...base,
        reason: "BELOW_MIN",
        detail: `unit ${line.unitPricePaise} < min ${line.minPricePaise}`,
      });
  }

  const subtotal = lines.reduce(
    (sum, l) => sum + l.listPricePaise * l.quantity,
    0,
  );
  const discount =
    orderDiscountPaise +
    lines.reduce(
      (sum, l) => sum + (l.listPricePaise - l.unitPricePaise) * l.quantity,
      0,
    );
  // Integer comparison: discount / subtotal > 70 / 100.
  if (subtotal > 0 && discount * 100 > subtotal * MAX_DISCOUNT_PERCENT) {
    const worst = [...lines].sort(
      (a, b) =>
        (b.listPricePaise - b.unitPricePaise) * b.quantity -
        (a.listPricePaise - a.unitPricePaise) * a.quantity,
    )[0];
    if (worst)
      violations.push({
        variantId: worst.variantId,
        productName: worst.productName,
        sizeGrams: worst.sizeGrams,
        attemptedPricePaise: worst.unitPricePaise,
        reason: "DISCOUNT_OVER_70",
        detail: `discount ${discount} of subtotal ${subtotal}`,
      });
  }
  return violations;
}

/** Admin save warnings that need the "Confirm" tick (never block on their own). */
export function priceWarnings(input: {
  price100: number;
  price250: number;
  previous100?: number | null;
  previous250?: number | null;
}): string[] {
  const warnings: string[] = [];
  // Per gram: price250 / 250 >= price100 / 100  ⇔  price250 * 100 >= price100 * 250.
  if (input.price250 * 100 >= input.price100 * 250)
    warnings.push(
      "The 250 g pack costs as much per gram as the 100 g pack, or more.",
    );
  for (const [size, now, before] of [
    [100, input.price100, input.previous100],
    [250, input.price250, input.previous250],
  ] as const) {
    if (before && Math.abs(now - before) * 100 > before * BIG_CHANGE_PERCENT)
      warnings.push(`The ${size} g price changed by more than 50%.`);
  }
  return warnings;
}
