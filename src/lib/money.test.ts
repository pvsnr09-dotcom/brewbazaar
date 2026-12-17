import { describe, expect, it } from "vitest";
import { formatPrice } from "./money";

describe("formatPrice", () => {
  it("formats 0 paise", () => {
    expect(formatPrice(0)).toBe("₹0");
  });

  it("formats 34900 paise as ₹349", () => {
    expect(formatPrice(34900)).toBe("₹349");
  });

  it("formats 129900 paise with a thousands separator", () => {
    expect(formatPrice(129900)).toBe("₹1,299");
  });

  it("uses Indian (lakh) digit grouping", () => {
    expect(formatPrice(12345600)).toBe("₹1,23,456");
  });

  it("keeps two decimals when the amount is not whole rupees", () => {
    expect(formatPrice(34950)).toBe("₹349.50");
  });

  it("rejects fractional paise", () => {
    expect(() => formatPrice(349.5)).toThrow(RangeError);
  });
});
