import { z } from "zod";

/**
 * Mock card payment (no real money, no payment provider). Pure and unit-testable.
 *
 * Card data is used only to decide the outcome of the mock charge. It is never stored, logged or
 * echoed back: the order keeps only a random `paymentRef`.
 */
export const TEST_CARDS = {
  /** Always approved: the order is PAID. */
  approve: "4242424242424242",
  /** Always declined: a FAILED order is recorded, stock and cart are unchanged. */
  decline: "4000000000000002",
} as const;

export const USE_TEST_CARD_MESSAGE =
  "Use a test card: 4242 4242 4242 4242 (approved) or 4000 0000 0000 0002 (declined).";

export type ChargeOutcome = "approved" | "declined" | "not_test_card";

/** Digits only: "4242 4242-4242 4242" → "4242424242424242". */
export function normaliseCardNumber(value: string): string {
  return value.replace(/[\s-]/g, "");
}

/** The mock charge: only the two test cards are accepted. */
export function mockCharge(cardNumber: string): ChargeOutcome {
  const digits = normaliseCardNumber(cardNumber);
  if (digits === TEST_CARDS.approve) return "approved";
  if (digits === TEST_CARDS.decline) return "declined";
  return "not_test_card";
}

/** "MM/YY" → { month, year } (year as 4 digits), or null if the format is wrong. */
export function parseExpiry(
  value: string,
): { month: number; year: number } | null {
  const match = /^(\d{2})\s*\/\s*(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const month = Number(match[1]);
  if (month < 1 || month > 12) return null;
  return { month, year: 2000 + Number(match[2]) };
}

/** A card is valid through the last day of its expiry month. */
export function isExpiryInFuture(value: string, now: Date): boolean {
  const expiry = parseExpiry(value);
  if (!expiry) return false;
  const nowMonths = now.getFullYear() * 12 + now.getMonth(); // getMonth() is 0-based
  const expiryMonths = expiry.year * 12 + (expiry.month - 1);
  return expiryMonths >= nowMonths;
}

/** Card fields for checkout. `now` is injectable so the expiry rule can be tested. */
export function cardSchema(now: () => Date = () => new Date()) {
  return z.object({
    cardNumber: z
      .string({ error: "Enter the card number." })
      .transform(normaliseCardNumber)
      .pipe(
        z.string().regex(/^\d{12,19}$/, "Enter the card number (digits only)."),
      ),
    expiry: z
      .string({ error: "Enter the expiry date as MM/YY." })
      .trim()
      .refine((value) => parseExpiry(value) !== null, {
        error: "Enter the expiry date as MM/YY.",
      })
      .refine((value) => isExpiryInFuture(value, now()), {
        error: "This card has expired.",
      }),
    cvc: z
      .string({ error: "Enter the 3-digit security code." })
      .trim()
      .regex(/^\d{3,4}$/, "Enter the 3-digit security code."),
  });
}

/** A reference for the order that says nothing about the card. */
export function mockPaymentRef(outcome: "approved" | "declined"): string {
  const random = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  return `mock_${outcome === "approved" ? "ok" : "declined"}_${random}`;
}
