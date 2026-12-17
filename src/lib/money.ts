const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  trailingZeroDisplay: "stripIfInteger",
});

/**
 * Formats an amount in paise (₹1 = 100 paise) for display, with Indian digit grouping.
 * Whole rupees drop the decimals: 34900 → "₹349", 34950 → "₹349.50".
 */
export function formatPrice(paise: number): string {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError(
      `formatPrice expects a whole number of paise, got ${paise}`,
    );
  }
  return inr.format(paise / 100);
}
