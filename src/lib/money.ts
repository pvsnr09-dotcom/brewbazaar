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

/** Rupees as typed in a form: whole rupees with up to 2 decimals, e.g. "349", "349.5", "349.50". */
export const RUPEES_PATTERN = /^(\d{1,6})(?:\.(\d{1,2}))?$/;

/**
 * Converts a typed rupee amount to integer paise without floating-point maths:
 * "349" → 34900, "349.5" → 34950, "0.05" → 5. Returns null for anything else
 * (negative, more than 2 decimals, letters, empty, more than ₹9,99,999).
 */
export function rupeesToPaise(rupees: string): number | null {
  const match = RUPEES_PATTERN.exec(rupees.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  return whole * 100 + fraction;
}

/** Paise to the text a form shows for editing: 34900 → "349", 34950 → "349.50". */
export function paiseToRupees(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new RangeError(
      `paiseToRupees expects whole paise >= 0, got ${paise}`,
    );
  }
  const whole = Math.floor(paise / 100);
  const fraction = paise % 100;
  return fraction === 0
    ? String(whole)
    : `${whole}.${String(fraction).padStart(2, "0")}`;
}
