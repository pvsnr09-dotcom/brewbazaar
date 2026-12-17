import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  getProductBySlug,
  getProducts,
  isProductVisible,
} from "@/server/products";
import { products as seedProducts } from "../../prisma/seed-data/products";

afterAll(async () => {
  await db.$disconnect();
});

describe("getProducts (test database)", () => {
  it("returns all 30 seeded products, each with a 100 g and a 250 g pack in that order", async () => {
    const list = await getProducts();
    expect(list).toHaveLength(30);
    for (const product of list) {
      expect(
        product.variants.map((v) => v.sizeGrams),
        product.slug,
      ).toEqual([100, 250]);
    }
  });

  it("sorts products by name", async () => {
    const names = (await getProducts()).map((p) => p.name);
    expect(names).toEqual(
      [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    );
  });

  it("computes fromPricePaise as the lowest pack price (Darjeeling First Flush)", async () => {
    const seed = seedProducts.find((p) => p.slug === "darjeeling-first-flush")!;
    const expected = Math.min(...seed.variants.map((v) => v.pricePaise));
    const product = (await getProducts()).find(
      (p) => p.slug === "darjeeling-first-flush",
    );
    expect(product?.fromPricePaise).toBe(expected);
    expect(expected).toBe(64900);
  });

  it("excludes hidden products", async () => {
    const slug = "earl-grey";
    await db.product.update({ where: { slug }, data: { isActive: false } });
    try {
      const list = await getProducts();
      expect(list.find((p) => p.slug === slug)).toBeUndefined();
      expect(list).toHaveLength(29);
    } finally {
      await db.product.update({ where: { slug }, data: { isActive: true } });
    }
    expect((await getProducts()).find((p) => p.slug === slug)).toBeDefined();
  });

  it.each(["white-peony", "kenya-aa"])(
    "%s is not sold out: only one of its packs is at stock 0",
    async (slug) => {
      const product = (await getProducts()).find((p) => p.slug === slug)!;
      expect(product.variants.filter((v) => v.stock === 0)).toHaveLength(1);
      expect(product.isSoldOut).toBe(false);
    },
  );

  it("returns plain objects, not Prisma model instances", async () => {
    const [first] = await getProducts();
    expect(Object.getPrototypeOf(first)).toBe(Object.prototype);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
  });
});

describe("getProductBySlug and isProductVisible (test database)", () => {
  it("returns a visible product with its detail fields", async () => {
    const product = await getProductBySlug("chikmagalur");
    expect(product?.name).toBe("Chikmagalur");
    expect(product?.roastLevel).toBe("MEDIUM");
    expect(product?.variants.map((v) => v.sizeGrams)).toEqual([100, 250]);
    expect(product?.brewTempC).toBe(93);
    expect(await isProductVisible("chikmagalur")).toBe(true);
  });

  it("returns null / false for an unknown slug", async () => {
    expect(await getProductBySlug("does-not-exist")).toBeNull();
    expect(await isProductVisible("does-not-exist")).toBe(false);
  });

  it("treats a hidden product as missing", async () => {
    const slug = "coorg";
    await db.product.update({ where: { slug }, data: { isActive: false } });
    try {
      expect(await getProductBySlug(slug)).toBeNull();
      expect(await isProductVisible(slug)).toBe(false);
    } finally {
      await db.product.update({ where: { slug }, data: { isActive: true } });
    }
  });
});
