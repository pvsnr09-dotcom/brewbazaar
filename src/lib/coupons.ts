import { formatPrice } from "@/lib/money";

/** Coupons (extras 2). Zod-free so client components may import it. Money is integer paise. */

export type CouponKind = "PERCENT" | "FLAT";
export const COUPON_CODE = /^[A-Z0-9]{3,20}$/;
export const INVALID_COUPON_MESSAGE = "This code isn't valid";

export function normaliseCode(input: string): string {
  return input.trim().toUpperCase();
}

/** PERCENT: floor(subtotal × value / 100). FLAT: min(value, subtotal). */
export function couponDiscountPaise(
  type: CouponKind,
  value: number,
  subtotalPaise: number,
): number {
  if (subtotalPaise <= 0) return 0;
  return type === "PERCENT"
    ? Math.floor((subtotalPaise * value) / 100)
    : Math.min(value, subtotalPaise);
}

export function minOrderMessage(minOrderPaise: number, subtotalPaise: number) {
  return `Add ${formatPrice(minOrderPaise - subtotalPaise)} more to use this code`;
}

export function couponLabel(type: CouponKind, value: number): string {
  return type === "PERCENT" ? `${value}% off` : `${formatPrice(value)} off`;
}
