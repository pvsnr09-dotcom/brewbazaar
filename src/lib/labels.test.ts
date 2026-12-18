import { describe, expect, it } from "vitest";
import {
  formatOrderDate,
  orderStatusLabel,
  productTypeLabel,
  roastLevelLabel,
} from "./labels";

describe("labels", () => {
  it.each([
    ["LIGHT", "Light roast"],
    ["MEDIUM", "Medium roast"],
    ["MEDIUM_DARK", "Medium-dark roast"],
    ["DARK", "Dark roast"],
  ] as const)("roast level %s reads as %s", (level, label) => {
    expect(roastLevelLabel(level)).toBe(label);
  });

  it("labels product types", () => {
    expect(productTypeLabel("TEA")).toBe("Tea");
    expect(productTypeLabel("COFFEE")).toBe("Coffee");
  });
});

describe("order labels", () => {
  it("names every order status", () => {
    expect(orderStatusLabel("PAID")).toBe("Paid");
    expect(orderStatusLabel("FAILED")).toBe("Payment declined");
    expect(orderStatusLabel("CANCELLED")).toBe("Cancelled");
  });

  it("formats order dates in Indian time", () => {
    expect(formatOrderDate(new Date("2026-12-18T10:35:00Z"))).toMatch(
      /18 Dec 2026.*4:05\s?pm/i,
    );
  });
});
