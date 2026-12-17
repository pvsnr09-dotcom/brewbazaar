import { afterAll, describe, expect, it } from "vitest";
import { parseCatalogParams, type RawParams } from "@/lib/catalog-params";
import { db } from "@/lib/db";
import { originCountries } from "@/lib/origin";
import {
  getFilterOptions,
  getProductPacks,
  searchProducts,
} from "@/server/products";

const search = (raw: RawParams) => searchProducts(parseCatalogParams(raw));
const slugs = async (raw: RawParams) =>
  (await search(raw)).items.map((p) => p.slug);

afterAll(async () => {
  await db.$disconnect();
});

describe("catalogue filters (test database)", () => {
  it("returns all 30 products with no filters, on one page", async () => {
    const result = await search({});
    expect(result.total).toBe(30);
    expect(result.items).toHaveLength(30);
    expect(result.pageCount).toBe(1);
    expect((await search({ page: "2" })).items).toEqual([]);
  });

  it("filters by type", async () => {
    const coffee = await search({ type: "COFFEE" });
    expect(coffee.total).toBe(15);
    expect(coffee.items.every((p) => p.type === "COFFEE")).toBe(true);
    expect(
      (await search({ type: "TEA" })).items.every((p) => p.type === "TEA"),
    ).toBe(true);
  });

  it("filters by origin country (any of), and 'India & Brazil' matches both", async () => {
    const india = await slugs({ origin: "India" });
    const brazil = await slugs({ origin: "Brazil" });
    expect(india).toContain("house-espresso-blend");
    expect(brazil).toContain("house-espresso-blend");
    expect(brazil).toContain("brazil-cerrado");
    const both = await slugs({ origin: ["India", "Kenya"] });
    expect(both).toEqual(
      expect.arrayContaining(["kenya-aa", "kenyan-black", "assam-ctc"]),
    );
    expect(both).toHaveLength(15);
  });

  it("requires ALL chosen taste notes", async () => {
    const result = await search({ taste: ["floral", "honey"] });
    expect(result.total).toBeGreaterThan(0);
    for (const p of result.items)
      expect(p.tasteNotes).toEqual(expect.arrayContaining(["floral", "honey"]));
    expect(result.total).toBeLessThan(
      (await search({ taste: "floral" })).total,
    );
  });

  it("filters by roast level (coffee only)", async () => {
    const dark = await search({ roast: "DARK" });
    expect(dark.items.map((p) => p.slug).sort()).toEqual([
      "house-espresso-blend",
      "monsooned-malabar",
      "sumatra-mandheling",
    ]);
    expect((await search({ roast: ["LIGHT", "DARK"] })).total).toBe(7);
  });

  it("searches name, origin, description and taste notes, case-insensitively", async () => {
    expect(await slugs({ q: "DARJEELING" })).toContain(
      "darjeeling-first-flush",
    );
    expect(await slugs({ q: "nyeri" })).toEqual(["kenya-aa"]); // origin
    // description: both Coorg ("pepper vines and cardamom") and the chai blend mention it
    expect(await slugs({ q: "cardamom" })).toEqual([
      "coorg",
      "masala-chai-blend",
    ]);
    expect(await slugs({ q: "minty" })).toEqual(["moroccan-mint"]); // taste note
    expect(
      (await search({ q: "choc" })).items.every(
        (p) => p.tasteNotes.includes("chocolatey") || /choc/i.test(p.name),
      ),
    ).toBe(true);
    expect((await search({ q: "zzzz-nothing" })).total).toBe(0);
  });

  it("combines filters (AND across kinds)", async () => {
    const result = await search({
      type: "COFFEE",
      origin: "India",
      taste: "spicy",
    });
    expect(result.total).toBeGreaterThan(0);
    for (const p of result.items) {
      expect(p.type).toBe("COFFEE");
      expect(p.origin.startsWith("India")).toBe(true);
      expect(p.tasteNotes).toContain("spicy");
    }
  });

  it("ignores bad parameters instead of failing", async () => {
    const result = await search({
      type: "JUICE",
      taste: "umami",
      roast: "BURNT",
      origin: "<x>",
      page: "-1",
      q: "%_%",
    });
    expect(result.total).toBe(30);
  });

  it("never lists hidden products", async () => {
    await db.product.update({
      where: { slug: "earl-grey" },
      data: { isActive: false },
    });
    try {
      expect(await slugs({ q: "earl" })).toEqual([]);
    } finally {
      await db.product.update({
        where: { slug: "earl-grey" },
        data: { isActive: true },
      });
    }
  });
});

describe("originCountries column", () => {
  it("is filled for every product and matches the origin text", async () => {
    const rows = await db.product.findMany({
      select: { slug: true, origin: true, originCountries: true },
    });
    for (const row of rows) {
      expect(row.originCountries, row.slug).toEqual(
        originCountries(row.origin),
      );
    }
  });

  it("drives the filter options", async () => {
    const options = await getFilterOptions();
    expect(options.countries).toEqual(
      expect.arrayContaining([
        "India",
        "Brazil",
        "Kenya",
        "Sri Lanka",
        "Morocco",
      ]),
    );
    expect(options.countries).not.toContain("India & Brazil");
    expect(options.tastes).toContain("chocolatey");
  });
});

describe("product packs (uncached price and stock)", () => {
  it("reflects a stock change immediately", async () => {
    const before = await getProductPacks("assam-ctc");
    const pack = before!.find((p) => p.sizeGrams === 100)!;
    await db.productVariant.update({
      where: { id: pack.id },
      data: { stock: pack.stock - 1 },
    });
    try {
      const after = await getProductPacks("assam-ctc");
      expect(after!.find((p) => p.sizeGrams === 100)!.stock).toBe(
        pack.stock - 1,
      );
    } finally {
      await db.productVariant.update({
        where: { id: pack.id },
        data: { stock: pack.stock },
      });
    }
  });

  it("returns null for an unknown product", async () => {
    expect(await getProductPacks("does-not-exist")).toBeNull();
  });
});
