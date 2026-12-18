import { describe, expect, it } from "vitest";
import {
  couponDiscountPaise,
  minOrderMessage,
  normaliseCode,
} from "@/lib/coupons";

describe("coupon maths", () => {
  it("PERCENT floors to whole paise", () => {
    expect(couponDiscountPaise("PERCENT", 10, 34950)).toBe(3495);
    expect(couponDiscountPaise("PERCENT", 15, 33333)).toBe(4999);
  });
  it("FLAT never exceeds the subtotal", () => {
    expect(couponDiscountPaise("FLAT", 10000, 99900)).toBe(10000);
    expect(couponDiscountPaise("FLAT", 10000, 5000)).toBe(5000);
    expect(couponDiscountPaise("FLAT", 10000, 0)).toBe(0);
  });
  it("normalises codes and explains the minimum", () => {
    expect(normaliseCode("  save100 ")).toBe("SAVE100");
    expect(minOrderMessage(99900, 69900)).toBe(
      "Add ₹300 more to use this code",
    );
  });
});
