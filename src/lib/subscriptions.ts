import { z } from "zod";
import { GRIND_VALUES } from "@/lib/labels";
import { cardSchema } from "@/lib/payment";
import { addressSchema } from "@/lib/validation/checkout";

/**
 * Monthly subscriptions (PLAN.md 7e, decision 6). Pure helpers so the date rules are unit-tested;
 * src/server/subscriptions.ts applies them. All dates are handled in UTC.
 */

export const MAX_SUBSCRIPTION_QUANTITY = 10;

/** "Skipped: out of stock" is what /account shows when a month couldn't be ordered. */
export const SKIPPED_OUT_OF_STOCK = "Skipped: out of stock";
export const ORDER_PLACED = "Order placed";

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * `date` plus `months` calendar months, keeping the time of day. The day is clamped to the end of
 * a shorter month: Jan 31 + 1 → Feb 28 (Feb 29 in a leap year).
 */
export function addMonths(date: Date, months: number): Date {
  const total = date.getUTCMonth() + months;
  const year = date.getUTCFullYear() + Math.floor(total / 12);
  const monthIndex = ((total % 12) + 12) % 12;
  const day = Math.min(date.getUTCDate(), daysInMonth(year, monthIndex));
  return new Date(
    Date.UTC(
      year,
      monthIndex,
      day,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}

export function addMonth(date: Date): Date {
  return addMonths(date, 1);
}

/**
 * The next monthly run after `now`, counted from the day the subscription started (`anchor`), so
 * the day doesn't drift: a Jan 31 subscription runs Feb 28, then Mar 31. Missed months (the cron
 * didn't run) are skipped, never ordered in a burst.
 */
export function nextRunAfter(anchor: Date, now: Date): Date {
  let months = 1;
  let next = addMonths(anchor, months);
  while (next.getTime() <= now.getTime()) {
    months += 1;
    next = addMonths(anchor, months);
  }
  return next;
}

/** "2027-01" (UTC). */
export function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** One order per subscription per month: `sub:<id>:<YYYY-MM>` (unique in the database). */
export function subscriptionOrderKey(subscriptionId: string, period: Date) {
  return `sub:${subscriptionId}:${monthKey(period)}`;
}

/** POST /api/subscriptions: the pack, grind and quantity, the address and the test card. */
export function subscribeSchema(now?: () => Date) {
  return addressSchema.extend(cardSchema(now).shape).extend({
    variantId: z
      .string({ error: "Choose a pack size." })
      .regex(/^[a-z0-9]{10,40}$/, "Choose a pack size."),
    grind: z.enum(GRIND_VALUES).nullable().optional().default(null),
    quantity: z.coerce
      .number({ error: "Choose a quantity." })
      .int("Choose a whole number.")
      .min(1, "Choose a quantity of at least 1.")
      .max(
        MAX_SUBSCRIPTION_QUANTITY,
        `Choose at most ${MAX_SUBSCRIPTION_QUANTITY} a month.`,
      )
      .optional()
      .default(1),
  });
}

export type SubscribeInput = z.output<ReturnType<typeof subscribeSchema>>;

/** Route param for /api/subscriptions/[id]/cancel. */
export const subscriptionIdSchema = z.string().regex(/^[a-z0-9]{10,40}$/);
