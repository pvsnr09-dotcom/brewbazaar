import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { products, type SeedProduct } from "../../../prisma/seed-data/products";
import { productSchema } from "./product";

/** Every failing field path as "a.b.c", or "VALID" if the input passes. */
function failingPaths(input: unknown): string[] | "VALID" {
  const result = productSchema.safeParse(input);
  return result.success
    ? "VALID"
    : result.error.issues.map((issue) => issue.path.join("."));
}

function seedProduct(slug: string): SeedProduct {
  const product = products.find((p) => p.slug === slug);
  if (!product) throw new Error(`No seed product ${slug}`);
  return structuredClone(product);
}

describe("seed data", () => {
  it.each(products.map((p) => [p.slug, p] as const))(
    "%s passes the product schema",
    (_, p) => {
      expect(failingPaths(p)).toBe("VALID");
    },
  );

  it("has at least 25 products, with both tea and coffee", () => {
    expect(products.length).toBeGreaterThanOrEqual(25);
    expect(products.some((p) => p.type === "TEA")).toBe(true);
    expect(products.some((p) => p.type === "COFFEE")).toBe(true);
  });

  it("has unique slugs and unique names", () => {
    expect(new Set(products.map((p) => p.slug)).size).toBe(products.length);
    expect(new Set(products.map((p) => p.name)).size).toBe(products.length);
  });

  it("has an image file under public/ for every product", () => {
    const missing = products.filter(
      (p) => !existsSync(join(process.cwd(), "public", p.imageUrl)),
    );
    expect(missing.map((p) => p.imageUrl)).toEqual([]);
  });
});

describe("productSchema rejects bad products on the right field", () => {
  // Valid starting points: Assam CTC (tea, 100 g ₹199 / 250 g ₹449) and Chikmagalur (coffee).
  const tea = () => seedProduct("assam-ctc");
  const coffee = () => seedProduct("chikmagalur");

  const cases: [string, () => unknown, string[]][] = [
    [
      "tea with a roast level",
      () => ({ ...tea(), roastLevel: "LIGHT" }),
      ["roastLevel"],
    ],
    [
      "coffee without a roast level",
      () => ({ ...coffee(), roastLevel: null }),
      ["roastLevel"],
    ],
    [
      "missing 250 g pack",
      () => ({ ...tea(), variants: [tea().variants[0]] }),
      ["variants"],
    ],
    [
      "duplicate 100 g pack",
      () => ({ ...tea(), variants: [tea().variants[0], tea().variants[0]] }),
      ["variants"],
    ],
    [
      "250 g cheaper than 100 g",
      () => {
        const p = tea();
        p.variants[1].pricePaise = p.variants[0].pricePaise - 100;
        return p;
      },
      ["variants.1.pricePaise"],
    ],
    [
      "250 g at exactly 2.5× the 100 g price",
      () => {
        const p = tea();
        p.variants[1].pricePaise = p.variants[0].pricePaise * 2.5;
        return p;
      },
      ["variants.1.pricePaise"],
    ],
    [
      "price 0",
      () => {
        const p = tea();
        p.variants[0].pricePaise = 0;
        return p;
      },
      ["variants.0.pricePaise"],
    ],
    [
      "fractional price",
      () => {
        const p = tea();
        p.variants[0].pricePaise = 19900.5;
        return p;
      },
      ["variants.0.pricePaise"],
    ],
    [
      "negative stock",
      () => {
        const p = tea();
        p.variants[0].stock = -1;
        return p;
      },
      ["variants.0.stock"],
    ],
    [
      "only 1 taste note",
      () => ({ ...tea(), tasteNotes: ["malty"] }),
      ["tasteNotes"],
    ],
    [
      "unknown taste note",
      () => ({ ...tea(), tasteNotes: ["malty", "earthy", "umami"] }),
      ["tasteNotes.2"],
    ],
    [
      "duplicate taste note",
      () => ({ ...tea(), tasteNotes: ["malty", "malty", "earthy"] }),
      ["tasteNotes"],
    ],
    [
      'bad slug "Darjeeling Tea"',
      () => ({ ...tea(), slug: "Darjeeling Tea" }),
      ["slug"],
    ],
    [
      "brew temperature 120 °C",
      () => ({ ...tea(), brewTempC: 120 }),
      ["brewTempC"],
    ],
    [
      "protocol-relative image URL",
      () => ({ ...tea(), imageUrl: "//evil.example/x.svg" }),
      ["imageUrl"],
    ],
  ];

  it.each(cases)("%s", (_, makeInput, expectedPaths) => {
    expect(failingPaths(makeInput())).toEqual(expectedPaths);
  });

  it("accepts an https image URL", () => {
    expect(
      failingPaths({ ...tea(), imageUrl: "https://cdn.example/x.png" }),
    ).toBe("VALID");
  });
});
