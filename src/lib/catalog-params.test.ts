import { describe, expect, it } from "vitest";
import {
  catalogQueryString,
  filterChips,
  hasActiveFilters,
  parseCatalogParams,
} from "./catalog-params";

const labels = {
  type: (t: string) => t.toLowerCase(),
  roast: (r: string) => r.toLowerCase(),
};

describe("parseCatalogParams", () => {
  it("defaults to no filters on page 1", () => {
    expect(parseCatalogParams({})).toEqual({
      origins: [],
      tastes: [],
      roasts: [],
      page: 1,
    });
  });

  it("reads every filter, normalising case, order and duplicates", () => {
    const f = parseCatalogParams({
      q: "  Darjeeling   tea ",
      type: "coffee",
      origin: ["Kenya", "India", "kenya"],
      taste: ["Honey", "floral", "honey"],
      roast: ["dark", "LIGHT"],
      page: "2",
    });
    expect(f).toEqual({
      q: "Darjeeling tea",
      type: "COFFEE",
      origins: ["India", "Kenya"],
      tastes: ["floral", "honey"],
      roasts: ["DARK", "LIGHT"],
      page: 2,
    });
  });

  it.each([
    ["an unknown type", { type: "JUICE" }],
    ["an unknown taste note", { taste: "umami" }],
    ["an unknown roast", { roast: "BURNT" }],
    ["a markup origin", { origin: "<script>" }],
    ["a negative page", { page: "-3" }],
    ["a fractional page", { page: "1.5" }],
    ["a huge page", { page: "99999" }],
    ["search text that is only symbols", { q: "%%%___" }],
  ])("ignores %s", (_, raw) => {
    expect(hasActiveFilters(parseCatalogParams(raw))).toBe(false);
    expect(parseCatalogParams(raw).page).toBe(1);
  });

  it("strips LIKE wildcards and symbols from the search text", () => {
    expect(parseCatalogParams({ q: "50% off_now; DROP" }).q).toBe(
      "50 off now DROP",
    );
  });

  it("drops roast filters when the type is tea (roast is coffee-only)", () => {
    expect(parseCatalogParams({ type: "TEA", roast: "DARK" }).roasts).toEqual(
      [],
    );
  });
});

describe("catalogQueryString and chips", () => {
  it("round-trips through the URL", () => {
    const f = parseCatalogParams({
      q: "chai",
      type: "TEA",
      origin: ["India"],
      taste: ["spicy", "malty"],
      page: "3",
    });
    const query = catalogQueryString(f);
    expect(query).toBe(
      "?q=chai&type=TEA&origin=India&taste=malty&taste=spicy&page=3",
    );
    expect(
      parseCatalogParams(
        Object.fromEntries(groupParams(new URLSearchParams(query))),
      ),
    ).toEqual(f);
  });

  it("is empty for no filters on page 1", () => {
    expect(catalogQueryString(parseCatalogParams({}))).toBe("");
  });

  it("makes one chip per value, each removing only itself and resetting the page", () => {
    const f = parseCatalogParams({
      type: "COFFEE",
      taste: ["earthy", "spicy"],
      page: "2",
    });
    const chips = filterChips(f, labels);
    expect(chips.map((c) => c.label)).toEqual(["coffee", "earthy", "spicy"]);
    expect(chips.find((c) => c.label === "earthy")?.href).toBe(
      "/products?type=COFFEE&taste=spicy",
    );
  });
});

function groupParams(params: URLSearchParams): [string, string | string[]][] {
  const out = new Map<string, string[]>();
  for (const [key, value] of params)
    out.set(key, [...(out.get(key) ?? []), value]);
  return [...out].map(([k, v]) => [k, v.length === 1 ? v[0]! : v]);
}
