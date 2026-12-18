import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { DAY_MS, markdownsFor, writeOffExpired } from "@/server/batches";
import { placeOrder } from "@/server/checkout";
import { cancelOrder } from "@/server/fulfilment";
import { priceGuard } from "@/server/price-guard";
import { getProductPacks } from "@/server/products";
import { TEST_EMAIL_PATTERNS, deleteTestUsers } from "../support/test-db";
import { createTestProduct, newUser, type TestProduct } from "./helpers";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidateTag,
}));

const stamp = randomUUID().slice(0, 8);
let n = 0;
const NOW = Date.now();
const inDays = (d: number) => new Date(NOW + d * DAY_MS);

/** A coffee whose 100 g pack (₹349, floor ₹174.50) holds exactly the given batches. */
async function productWithBatches(
  batches: { quantity: number; days: number }[],
): Promise<TestProduct> {
  n += 1;
  const total = batches.reduce((s, b) => s + b.quantity, 0);
  const p = await createTestProduct(`it-${stamp}-batch-${n}`, {
    stock: { small: total, large: 5 },
  });
  await db.stockBatch.createMany({
    data: batches.map((b) => ({
      variantId: p.small,
      quantity: b.quantity,
      expiresAt: inDays(b.days),
    })),
  });
  return p;
}

async function buy(p: TestProduct, quantity: number) {
  const user = await newUser();
  await db.cart.create({
    data: {
      userId: user.id,
      items: { create: [{ variantId: p.small, grind: "FILTER", quantity }] },
    },
  });
  const result = await placeOrder(user.id, {
    fullName: "Asha Rao",
    phone: "9876543210",
    line1: "12 MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
    cardNumber: "4242 4242 4242 4242",
    expiry: "12/30",
    cvc: "123",
    idempotencyKey: randomUUID(),
  });
  return { user, result };
}

const batchesOf = (variantId: string) =>
  db.stockBatch.findMany({
    where: { variantId },
    orderBy: { expiresAt: "asc" },
    select: { quantity: true, writtenOffQuantity: true },
  });
const stockOf = async (id: string) =>
  (await db.productVariant.findUniqueOrThrow({ where: { id } })).stock;

afterAll(async () => {
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
  await db.product.deleteMany({
    where: { slug: { startsWith: `it-${stamp}-batch-` } },
  });
});

describe("expiry batches", () => {
  it("allocates first-expiry-first-out across two batches", async () => {
    const p = await productWithBatches([
      { quantity: 5, days: 300 },
      { quantity: 3, days: 200 },
    ]);
    const { result } = await buy(p, 4);
    expect(result).toMatchObject({ ok: true });
    // The 200-day batch (3) empties first, then 1 from the 300-day batch.
    expect((await batchesOf(p.small)).map((b) => b.quantity)).toEqual([0, 4]);
    expect(await stockOf(p.small)).toBe(4);
    const links = await db.orderItemBatch.findMany({
      where: { orderItem: { variantId: p.small } },
    });
    expect(links.map((l) => l.quantity).sort()).toEqual([1, 3]);
  });

  it("never sells an expired batch", async () => {
    const p = await productWithBatches([
      { quantity: 4, days: -1 },
      { quantity: 2, days: 200 },
    ]);
    const packs = await getProductPacks(p.slug);
    expect(packs?.[0]?.stock).toBe(2); // sellable, not 6
    const { result } = await buy(p, 3);
    expect(result).toMatchObject({ ok: false, error: "out_of_stock" });
    expect((await batchesOf(p.small)).map((b) => b.quantity)).toEqual([4, 2]);
    expect(await stockOf(p.small)).toBe(6);
    expect((await buy(p, 2)).result).toMatchObject({ ok: true });
    expect((await batchesOf(p.small)).map((b) => b.quantity)).toEqual([4, 0]);
  });

  it("a cancel puts the units back into the same batches", async () => {
    const p = await productWithBatches([
      { quantity: 2, days: 100 },
      { quantity: 5, days: 300 },
    ]);
    const { user, result } = await buy(p, 4);
    if (!result.ok) throw new Error("checkout failed");
    expect((await batchesOf(p.small)).map((b) => b.quantity)).toEqual([0, 3]);
    await cancelOrder(user.id, result.orderId);
    await cancelOrder(user.id, result.orderId); // idempotent
    expect((await batchesOf(p.small)).map((b) => b.quantity)).toEqual([2, 5]);
    expect(await stockOf(p.small)).toBe(7);
  });

  it("marks down by the next batch's expiry: 61 → 0%, 60 → 10%, 31 → 10%, 30 → 25%", async () => {
    const cases: [number, number][] = [
      [61, 0],
      [60, 10],
      [31, 10],
      [30, 25],
    ];
    for (const [days, percent] of cases) {
      const p = await productWithBatches([{ quantity: 3, days }]);
      const m = await markdownsFor(db, [p.small], new Date(NOW));
      expect(m.get(p.small)?.percent ?? 0).toBe(percent);
    }
    const p = await productWithBatches([{ quantity: 3, days: 30 }]);
    const packs = await getProductPacks(p.slug, new Date(NOW));
    expect(packs?.[0]).toMatchObject({
      pricePaise: 26175, // ₹349 − 25%
      markdown: { listPricePaise: 34900, percent: 25 },
    });
    const { result } = await buy(p, 1);
    expect(result).toMatchObject({ ok: true });
    const item = await db.orderItem.findFirstOrThrow({
      where: { variantId: p.small },
    });
    expect(item.unitPricePaise).toBe(26175);
  });

  it("a markdown still respects the floor: the price guard has the final say", async () => {
    const p = await productWithBatches([{ quantity: 3, days: 10 }]);
    // Floor raised to ₹300: 25% off ₹349 = ₹261.75 is below it.
    await db.productVariant.update({
      where: { id: p.small },
      data: { minPricePaise: 30000 },
    });
    const guard = await priceGuard(db, [{ variantId: p.small, quantity: 1 }], {
      now: new Date(NOW),
    });
    expect(guard).toMatchObject({ ok: false });
    const { result } = await buy(p, 1);
    expect(result).toMatchObject({ ok: false, error: "price_blocked" });
    expect(await stockOf(p.small)).toBe(3);
    await db.priceAlert.deleteMany({ where: { variantId: p.small } });
  });

  it("the cron writes off expired batches without deleting them", async () => {
    const p = await productWithBatches([
      { quantity: 4, days: -2 },
      { quantity: 2, days: 200 },
    ]);
    const done = await writeOffExpired(new Date(NOW));
    expect(done.find((d) => d.variantId === p.small)?.quantity).toBe(4);
    expect(await batchesOf(p.small)).toEqual([
      { quantity: 0, writtenOffQuantity: 4 },
      { quantity: 2, writtenOffQuantity: 0 },
    ]);
    expect(await stockOf(p.small)).toBe(2);
    await writeOffExpired(new Date(NOW)); // twice changes nothing
    expect(await stockOf(p.small)).toBe(2);
  });
});
