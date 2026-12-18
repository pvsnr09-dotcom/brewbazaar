import { z } from "zod";
import { INDIAN_STATES } from "@/lib/india";
import { cardSchema } from "@/lib/payment";

/**
 * Indian phone number: 10 digits, optionally written with +91 (spaces and dashes allowed).
 * Stored as the 10 digits.
 */
export function normalisePhone(value: string): string | null {
  const compact = value.replace(/[\s-]/g, "");
  const match = /^(?:\+91)?(\d{10})$/.exec(compact);
  return match ? match[1] : null;
}

const text = (label: string, min: number, max: number) =>
  z
    .string({ error: `Enter ${label}.` })
    .trim()
    .min(min, `Enter ${label}.`)
    .max(max, `Keep ${label} under ${max} characters.`);

export const addressSchema = z.object({
  fullName: text("your full name", 2, 80),
  phone: z
    .string({ error: "Enter a 10-digit phone number." })
    .transform((value, ctx) => {
      const phone = normalisePhone(value);
      if (phone === null) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a 10-digit phone number (you can start with +91).",
        });
        return z.NEVER;
      }
      return phone;
    }),
  line1: text("the address", 3, 120),
  line2: z
    .string()
    .trim()
    .max(120, "Keep the address under 120 characters.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  city: text("the city", 2, 60),
  state: z.enum(INDIAN_STATES, { error: "Choose a state." }),
  pincode: z
    .string({ error: "Enter a 6-digit pincode." })
    .trim()
    .regex(/^[1-9]\d{5}$/, "Enter a 6-digit pincode."),
});

export type AddressInput = z.output<typeof addressSchema>;

/** Everything the checkout endpoint accepts. The idempotency key is one per checkout attempt. */
export function checkoutSchema(now?: () => Date) {
  return addressSchema.extend(cardSchema(now).shape).extend({
    idempotencyKey: z.uuid({ error: "Reload the page and try again." }),
  });
}

export type CheckoutInput = z.output<ReturnType<typeof checkoutSchema>>;
