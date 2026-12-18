import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import {
  AI_UNAVAILABLE_MESSAGE,
  checkPriceWithAi,
  scanCatalogPrices,
} from "@/server/ai-price-check";
import { setAiStub } from "@/server/ai/stub";
import { createProduct } from "@/server/admin-products";
import { TEST_EMAIL_PATTERNS, deleteTestUsers } from "../support/test-db";
import { createTestProduct } from "./helpers";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidateTag,
}));

const stamp = randomUUID().slice(0, 8);

function coffeeForm(price100: string, price250: string, slug: string) {
  return {
    name: `IT AI Coffee ${slug}`,
    slug: `it-${stamp}-ai-${slug}`,
    type: "COFFEE",
    origin: "India, Coorg",
    description: "Integration-test coffee for the AI price check.",
    tasteNotes: ["nutty", "caramel"],
    roastLevel: "MEDIUM",
    imageUrl: "",
    brewWaterMl: "250",
    brewTempC: "93",
    brewTimeSec: "240",
    price100,
    stock100: "5",
    price250,
    stock250: "5",
    min100: price100,
    min250: price250,
  };
}

afterEach(() => setAiStub("price-check", null));
afterAll(async () => {
  await db.priceAlert.deleteMany({
    where: { productName: { startsWith: `IT it-${stamp}-ai-` } },
  });
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
  await db.product.deleteMany({
    where: { slug: { startsWith: `it-${stamp}-ai-` } },
  });
});

const input = (pricePaise: number) => ({
  productType: "COFFEE" as const,
  origin: "India, Coorg",
  sizeGrams: 100,
  pricePaise,
  minPricePaise: pricePaise,
  similar: [{ sizeGrams: 100, pricePaise: 34900 }],
});

describe("wrong-price guard, layer 2 (AI, stub provider)", () => {
  it("the stub flags a ₹10 coffee and passes a ₹349 one", async () => {
    expect(await checkPriceWithAi(input(1000))).toMatchObject({
      status: "checked",
      suspicious: true,
    });
    expect(await checkPriceWithAi(input(34900))).toMatchObject({
      status: "checked",
      suspicious: false,
    });
  });

  it("a suspicious price needs the Confirm tick on save, with the AI's reason", async () => {
    // ₹60 / ₹140: above the ₹50 floor, but under ₹100 per 100 g → the stub says suspicious.
    const refused = await createProduct(coffeeForm("60", "140", "cheap"));
    expect(refused).toMatchObject({ ok: false, status: 400 });
    expect(JSON.stringify(refused)).toContain("AI check (100 g)");
    const saved = await createProduct({
      ...coffeeForm("60", "140", "cheap"),
      confirmPrice: "on",
    });
    expect(saved).toMatchObject({ ok: true, aiCheck: "checked" });
  });

  it("falls back cleanly when the AI fails: rules only, never blocks on AI alone", async () => {
    setAiStub("price-check", () => {
      throw new Error("provider down");
    });
    expect(await checkPriceWithAi(input(1000))).toEqual({
      status: "unavailable",
    });
    const saved = await createProduct(coffeeForm("60", "140", "down"));
    expect(saved).toMatchObject({ ok: true, aiCheck: "unavailable" });
  });

  it("invalid AI output also falls back", async () => {
    setAiStub("price-check", () => ({ suspicious: "maybe" }));
    expect(await checkPriceWithAi(input(1000))).toEqual({
      status: "unavailable",
    });
  });

  it("the daily scan writes an AI price alert for a suspicious pack, once a week at most", async () => {
    const p = await createTestProduct(`it-${stamp}-ai-scan`, {
      prices: { small: 6000, large: 14000 },
    });
    await scanCatalogPrices(new Date());
    await scanCatalogPrices(new Date());
    const alerts = await db.priceAlert.findMany({
      where: { variantId: p.small, reason: "AI" },
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      source: "ai-scan",
      attemptedPricePaise: 6000,
    });
  });

  it("names the fallback message the admin sees", () => {
    expect(AI_UNAVAILABLE_MESSAGE).toBe(
      "AI check unavailable; rules check only",
    );
  });
});
