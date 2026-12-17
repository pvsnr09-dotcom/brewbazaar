import { describe, expect, it } from "vitest";
import { isSoldOut, lowestPricePaise } from "./variants";

describe("lowestPricePaise", () => {
  it("returns the cheapest pack whatever the order", () => {
    expect(
      lowestPricePaise([
        { pricePaise: 44900, stock: 3 },
        { pricePaise: 19900, stock: 0 },
      ]),
    ).toBe(19900);
  });

  it("throws when there are no variants", () => {
    expect(() => lowestPricePaise([])).toThrow(RangeError);
  });
});

describe("isSoldOut", () => {
  it("is true only when every pack is at stock 0", () => {
    expect(
      isSoldOut([
        { pricePaise: 1, stock: 0 },
        { pricePaise: 2, stock: 0 },
      ]),
    ).toBe(true);
  });

  it("is false when one pack is still in stock", () => {
    expect(
      isSoldOut([
        { pricePaise: 1, stock: 0 },
        { pricePaise: 2, stock: 6 },
      ]),
    ).toBe(false);
  });

  it("treats a product with no packs as sold out", () => {
    expect(isSoldOut([])).toBe(true);
  });
});
