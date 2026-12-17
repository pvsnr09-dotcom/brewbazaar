export type PricedVariant = { pricePaise: number; stock: number };

/** The lowest price among a product's packs ("from ₹X"). */
export function lowestPricePaise(variants: readonly PricedVariant[]): number {
  if (variants.length === 0) {
    throw new RangeError("lowestPricePaise needs at least one variant");
  }
  return Math.min(...variants.map((v) => v.pricePaise));
}

/** True when no pack can be bought: every variant is at stock 0 (or there are none). */
export function isSoldOut(variants: readonly PricedVariant[]): boolean {
  return variants.every((v) => v.stock <= 0);
}
