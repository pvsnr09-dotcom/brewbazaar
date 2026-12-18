import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { products, type SeedProduct } from "../../../prisma/seed-data/products";
import { placeholderImageFor, resolveProductImage } from "../product-image";
import { parseProductForm, productSchema } from "./product";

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

describe("admin product form (parseProductForm)", () => {
  const valid = {
    name: "Nilgiri Frost",
    slug: "nilgiri-frost",
    type: "TEA",
    origin: "India, Nilgiris",
    description: "A bright winter-flush tea from the Nilgiri hills.",
    tasteNotes: ["floral", "citrus"],
    roastLevel: "",
    imageUrl: "",
    brewWaterMl: "200",
    brewTempC: "90",
    brewTimeSec: "180",
    price100: "349.50",
    stock100: "20",
    price250: "799",
    stock250: "8",
  };
  const coffee = { ...valid, type: "COFFEE", roastLevel: "MEDIUM" };

  function errorsOf(input: unknown, mode: "create" | "edit" = "create") {
    const result = parseProductForm(input, mode);
    return result.success ? "VALID" : result.fieldErrors;
  }

  it("accepts a valid tea and converts rupees to paise", () => {
    const result = parseProductForm(valid, "create");
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.variants).toEqual([
      { sizeGrams: 100, pricePaise: 34950, minPricePaise: 17475, stock: 20 },
      { sizeGrams: 250, pricePaise: 79900, minPricePaise: 39950, stock: 8 },
    ]);
    expect(result.data.roastLevel).toBeNull();
    expect(result.data.imageUrl).toBeNull();
    expect(result.data.slug).toBe("nilgiri-frost");
    expect(result.data.youtubeVideoId).toBeNull();
    expect(result.data.confirmPrice).toBe(false);
  });

  it("takes a minimum price and a YouTube link (stores only the ID)", () => {
    const result = parseProductForm(
      {
        ...valid,
        min100: "200",
        min250: "450",
        youtubeUrl: "https://youtu.be/dQw4w9WgXcQ",
        confirmPrice: "on",
      },
      "create",
    );
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.variants.map((v) => v.minPricePaise)).toEqual([
      20000, 45000,
    ]);
    expect(result.data.youtubeVideoId).toBe("dQw4w9WgXcQ");
    expect(result.data.confirmPrice).toBe(true);
  });

  it("rejects a minimum price above the price, a zero minimum, and a non-YouTube link", () => {
    expect(errorsOf({ ...valid, min100: "400" })).toMatchObject({
      min100: expect.stringContaining("can't be more than its price"),
    });
    expect(errorsOf({ ...valid, min250: "0" })).toMatchObject({
      min250: expect.stringContaining("more than ₹0"),
    });
    expect(
      errorsOf({ ...valid, youtubeUrl: "https://vimeo.com/123456" }),
    ).toMatchObject({ youtubeUrl: expect.stringContaining("youtu.be/") });
  });

  it("produces data that also passes the stored product schema", () => {
    for (const input of [valid, coffee]) {
      const result = parseProductForm(input, "create");
      if (!result.success) throw new Error(JSON.stringify(result.fieldErrors));
      const { imageUrl, slug, ...rest } = result.data;
      expect(
        productSchema.safeParse({
          ...rest,
          slug,
          imageUrl: imageUrl ?? "/products/_placeholder-tea.svg",
        }).success,
      ).toBe(true);
    }
  });

  it("accepts numbers as well as strings", () => {
    expect(
      errorsOf({ ...valid, brewWaterMl: 200, price100: 349, stock100: 0 }),
    ).toBe("VALID");
  });

  it("drops a roast level sent for a tea", () => {
    const result = parseProductForm({ ...valid, roastLevel: "DARK" }, "create");
    expect(result.success && result.data.roastLevel).toBeNull();
  });

  it("drops the slug in edit mode and doesn't require it", () => {
    const result = parseProductForm({ ...valid, slug: undefined }, "edit");
    expect(result.success).toBe(true);
    expect(result.success && "slug" in result.data).toBe(false);
  });

  it.each<[string, Record<string, unknown>, string]>([
    ["missing name", { name: "" }, "name"],
    ["one-letter name", { name: "A" }, "name"],
    ["missing slug on create", { slug: "" }, "slug"],
    ["slug not kebab-case", { slug: "Nilgiri Frost" }, "slug"],
    ["slug with a double hyphen", { slug: "nilgiri--frost" }, "slug"],
    ["unknown type", { type: "JUICE" }, "type"],
    ["missing origin", { origin: " " }, "origin"],
    ["short description", { description: "Nice." }, "description"],
    ["one taste note", { tasteNotes: ["floral"] }, "tasteNotes"],
    [
      "seven taste notes",
      {
        tasteNotes: [
          "floral",
          "fruity",
          "citrus",
          "malty",
          "nutty",
          "honey",
          "woody",
        ],
      },
      "tasteNotes",
    ],
    [
      "a note outside the vocabulary",
      { tasteNotes: ["floral", "salty"] },
      "tasteNotes",
    ],
    ["repeated notes", { tasteNotes: ["floral", "floral"] }, "tasteNotes"],
    [
      "coffee without a roast",
      { type: "COFFEE", roastLevel: "" },
      "roastLevel",
    ],
    ["unknown roast", { type: "COFFEE", roastLevel: "BURNT" }, "roastLevel"],
    ["http image", { imageUrl: "http://example.com/x.png" }, "imageUrl"],
    ["relative image", { imageUrl: "/products/x.svg" }, "imageUrl"],
    ["javascript: image", { imageUrl: "javascript:alert(1)" }, "imageUrl"],
    ["water below 50", { brewWaterMl: "49" }, "brewWaterMl"],
    ["water above 1000", { brewWaterMl: "1001" }, "brewWaterMl"],
    ["temperature below 60", { brewTempC: "59" }, "brewTempC"],
    ["temperature above 100", { brewTempC: "101" }, "brewTempC"],
    ["time below 30", { brewTimeSec: "29" }, "brewTimeSec"],
    ["time above 600", { brewTimeSec: "601" }, "brewTimeSec"],
    ["fractional time", { brewTimeSec: "60.5" }, "brewTimeSec"],
    ["missing 100 g price", { price100: "" }, "price100"],
    ["zero price", { price100: "0" }, "price100"],
    ["negative price", { price100: "-5" }, "price100"],
    ["three decimals", { price100: "349.999" }, "price100"],
    ["price with a comma", { price100: "1,299" }, "price100"],
    ["250 g not dearer than 100 g", { price250: "349.50" }, "price250"],
    ["250 g at 2.5× the 100 g", { price250: "873.75" }, "price250"],
    ["negative stock", { stock100: "-1" }, "stock100"],
    ["fractional stock", { stock250: "1.5" }, "stock250"],
    ["stock too large", { stock250: "100001" }, "stock250"],
  ])("rejects %s", (_, change, field) => {
    const errors = errorsOf({ ...valid, ...change });
    expect(errors).not.toBe("VALID");
    expect(Object.keys(errors)).toContain(field);
  });

  it("rejects a missing body", () => {
    expect(errorsOf(undefined)).not.toBe("VALID");
  });
});

describe("product images", () => {
  it("picks the placeholder by type and roast", () => {
    expect(placeholderImageFor("TEA", null)).toBe(
      "/products/_placeholder-tea.svg",
    );
    expect(placeholderImageFor("COFFEE", "MEDIUM_DARK")).toBe(
      "/products/_placeholder-coffee-medium-dark.svg",
    );
  });

  it("every placeholder file exists", () => {
    const files = [
      placeholderImageFor("TEA", null),
      ...(["LIGHT", "MEDIUM", "MEDIUM_DARK", "DARK"] as const).map((r) =>
        placeholderImageFor("COFFEE", r),
      ),
    ];
    for (const file of files)
      expect(existsSync(join(process.cwd(), "public", file))).toBe(true);
  });

  it("keeps a typed URL, then a built-in image, else the matching placeholder", () => {
    const url = "https://images.example.com/tea.jpg";
    expect(
      resolveProductImage(url, "/products/assam-ctc.svg", "TEA", null),
    ).toBe(url);
    expect(
      resolveProductImage(null, "/products/assam-ctc.svg", "TEA", null),
    ).toBe("/products/assam-ctc.svg");
    expect(
      resolveProductImage(
        null,
        "/products/_placeholder-coffee-light.svg",
        "COFFEE",
        "DARK",
      ),
    ).toBe("/products/_placeholder-coffee-dark.svg");
    expect(resolveProductImage(null, url, "COFFEE", "LIGHT")).toBe(
      "/products/_placeholder-coffee-light.svg",
    );
  });
});

describe("admin product form: every error at once", () => {
  it("reports roast and price-ratio errors even when other fields fail too", () => {
    const result = parseProductForm(
      {
        name: "X Coffee",
        slug: "x-coffee",
        type: "COFFEE",
        roastLevel: "",
        tasteNotes: ["floral"],
        price100: "400",
        price250: "1200",
      },
      "create",
    );
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.fieldErrors).toMatchObject({
      roastLevel: "Coffee needs a roast level",
      tasteNotes: "Pick at least 2 taste notes",
      price250: expect.stringContaining("less than 2.5×"),
      origin: expect.any(String),
      description: expect.any(String),
    });
  });
});
