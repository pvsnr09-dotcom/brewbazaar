import { describe, expect, it } from "vitest";
import {
  applyMarkdown,
  defaultMinPricePaise,
  markdownPercent,
  type PricedLine,
  priceViolations,
  priceWarnings,
} from "@/lib/price-rules";

const line = (over: Partial<PricedLine> = {}): PricedLine => ({
  variantId: "v1",
  productName: "Test",
  sizeGrams: 100,
  quantity: 1,
  listPricePaise: 30000,
  unitPricePaise: 30000,
  minPricePaise: 15000,
  ...over,
});

describe("priceViolations", () => {
  it("passes a normal line", () => {
    expect(priceViolations([line()])).toEqual([]);
  });
  it("blocks a unit price below the ₹50 floor", () => {
    const v = priceViolations([
      line({ listPricePaise: 100, unitPricePaise: 100, minPricePaise: 100 }),
    ]);
    expect(v.map((x) => x.reason)).toEqual(["BELOW_FLOOR"]);
  });
  it("blocks a unit price below the pack's minimum", () => {
    const v = priceViolations([line({ unitPricePaise: 14999 })]);
    expect(v.map((x) => x.reason)).toEqual(["BELOW_MIN"]);
  });
  it("allows exactly the minimum and exactly ₹50", () => {
    expect(priceViolations([line({ unitPricePaise: 15000 })])).toEqual([]);
    expect(
      priceViolations([
        line({
          listPricePaise: 5000,
          unitPricePaise: 5000,
          minPricePaise: 5000,
        }),
      ]),
    ).toEqual([]);
  });
  it("blocks a total discount over 70% of the undiscounted subtotal", () => {
    const v = priceViolations([
      line({ unitPricePaise: 8999, minPricePaise: 5000 }), // 70.003% off
    ]);
    expect(v.map((x) => x.reason)).toContain("DISCOUNT_OVER_70");
  });
  it("allows a discount of exactly 70%", () => {
    expect(
      priceViolations([line({ unitPricePaise: 9000, minPricePaise: 5000 })]),
    ).toEqual([]);
  });
});

describe("markdowns", () => {
  it("is 0 at 61 days, 10% at 60 and 31, 25% at 30", () => {
    expect(markdownPercent(61)).toBe(0);
    expect(markdownPercent(60)).toBe(10);
    expect(markdownPercent(31)).toBe(10);
    expect(markdownPercent(30)).toBe(25);
    expect(markdownPercent(null)).toBe(0);
  });
  it("rounds to whole paise", () => {
    expect(applyMarkdown(34900, 10)).toBe(31410);
    expect(applyMarkdown(34999, 25)).toBe(26249);
  });
});

describe("defaultMinPricePaise and priceWarnings", () => {
  it("is half the price, rounded up", () => {
    expect(defaultMinPricePaise(34900)).toBe(17450);
    expect(defaultMinPricePaise(34901)).toBe(17451);
  });
  it("warns on a >50% change and on per-gram parity, not otherwise", () => {
    expect(priceWarnings({ price100: 30000, price250: 65000 })).toEqual([]);
    expect(priceWarnings({ price100: 30000, price250: 75000 })).toHaveLength(1);
    expect(
      priceWarnings({
        price100: 30000,
        price250: 65000,
        previous100: 10000,
        previous250: 65000,
      }),
    ).toEqual(["The 100 g price changed by more than 50%."]);
    expect(
      priceWarnings({
        price100: 15000,
        price250: 35000,
        previous100: 30000,
        previous250: 35000,
      }),
    ).toEqual([]);
  });
});
