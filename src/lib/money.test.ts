import { describe, expect, it } from "vitest";
import { formatPrice, paiseToRupees, rupeesToPaise } from "./money";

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

describe("rupeesToPaise", () => {
  it.each([
    ["349", 34900],
    ["349.5", 34950],
    ["349.50", 34950],
    ["0.05", 5],
    [" 199 ", 19900],
    ["999999.99", 99999999],
  ])("%s → %i paise", (rupees, paise) => {
    expect(rupeesToPaise(rupees)).toBe(paise);
  });

  it.each(["", "-5", "3.999", "abc", "1,299", "1e3", "1000000", ".5", "12."])(
    "rejects %j",
    (rupees) => {
      expect(rupeesToPaise(rupees)).toBeNull();
    },
  );

  it("is exact where floating point is not (0.29 rupees)", () => {
    expect(rupeesToPaise("0.29")).toBe(29);
    expect(rupeesToPaise("1.15")).toBe(115);
  });
});

describe("paiseToRupees", () => {
  it.each([
    [34900, "349"],
    [34950, "349.50"],
    [5, "0.05"],
    [0, "0"],
  ])("%i → %s", (paise, rupees) => {
    expect(paiseToRupees(paise)).toBe(rupees);
  });

  it("round-trips with rupeesToPaise", () => {
    for (const paise of [1, 99, 100, 12345, 99999999])
      expect(rupeesToPaise(paiseToRupees(paise))).toBe(paise);
  });

  it("rejects negative or fractional paise", () => {
    expect(() => paiseToRupees(-1)).toThrow(RangeError);
    expect(() => paiseToRupees(1.5)).toThrow(RangeError);
  });
});
