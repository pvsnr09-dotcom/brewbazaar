import { describe, expect, it } from "vitest";
import { products } from "../../prisma/seed-data/products";
import { originCountries } from "./origin";

describe("originCountries", () => {
  it.each([
    ["India, Darjeeling", ["India"]],
    ["Sri Lanka, Nuwara Eliya", ["Sri Lanka"]],
    ["Morocco", ["Morocco"]],
    ["India & Brazil", ["India", "Brazil"]],
    ["  India  &  Brazil , blend ", ["India", "Brazil"]],
    ["Kenya & Kenya", ["Kenya"]],
    ["", []],
  ])("%j → %j", (origin, expected) => {
    expect(originCountries(origin)).toEqual(expected);
  });

  it("gives every seed product at least one country", () => {
    for (const product of products) {
      expect(
        originCountries(product.origin).length,
        product.slug,
      ).toBeGreaterThan(0);
    }
  });
});
