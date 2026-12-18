import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { PRICE_BLOCKED_MESSAGE } from "@/lib/price-rules";
import { SKIPPED_PRICE_CHECK } from "@/lib/subscriptions";
import { placeOrder } from "@/server/checkout";
import { runDueSubscriptions, subscribe } from "@/server/subscriptions";
import { TEST_EMAIL_PATTERNS, deleteTestUsers } from "../support/test-db";
import { createTestProduct, newUser, type TestProduct } from "./helpers";

// revalidateTag needs a Next.js request scope; record the calls instead.
const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidateTag,
}));

const stamp = randomUUID().slice(0, 8);
let n = 0;
async function product(): Promise<TestProduct> {
  n += 1;
  return createTestProduct(`it-${stamp}-guard-${n}`, {
    stock: { small: 10, large: 10 },
  });
}

const ADDRESS = {
  fullName: "Asha Rao",
  phone: "9876543210",
  line1: "12 MG Road",
  city: "Bengaluru",
  state: "Karnataka",
  pincode: "560001",
};
const body = () => ({
  ...ADDRESS,
  cardNumber: "4242 4242 4242 4242",
  expiry: "12/30",
  cvc: "123",
  idempotencyKey: randomUUID(),
});

async function cartWith(userId: string, variantId: string, quantity = 2) {
  await db.cart.create({
    data: {
      userId,
      items: { create: [{ variantId, grind: "FILTER", quantity }] },
    },
  });
}

/** Sets a pack's price straight in the DB (the floor must stay <= price: DB CHECK). */
async function setPrice(variantId: string, pricePaise: number, min: number) {
  await db.productVariant.update({
    where: { id: variantId },
    data: { minPricePaise: min, pricePaise },
  });
}

const stockOf = async (id: string) =>
  (await db.productVariant.findUniqueOrThrow({ where: { id } })).stock;

afterAll(async () => {
  await db.priceAlert.deleteMany({
    where: { productName: { startsWith: `IT it-${stamp}-guard-` } },
  });
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
  await db.product.deleteMany({
    where: { slug: { startsWith: `it-${stamp}-guard-` } },
  });
});

describe("wrong-price guard, layer 1", () => {
  it("blocks a ₹1 pack: no order, stock untouched, cart kept, alert written", async () => {
    const p = await product();
    await setPrice(p.small, 100, 100); // ₹1, below the ₹50 floor
    const user = await newUser();
    await cartWith(user.id, p.small);

    const result = await placeOrder(user.id, body());

    expect(result).toMatchObject({
      ok: false,
      status: 409,
      error: "price_blocked",
      message: PRICE_BLOCKED_MESSAGE,
    });
    expect(await stockOf(p.small)).toBe(10);
    expect(await db.order.count({ where: { userId: user.id } })).toBe(0);
    expect(
      await db.cartItem.count({ where: { cart: { userId: user.id } } }),
    ).toBe(1);
    const alerts = await db.priceAlert.findMany({
      where: { variantId: p.small },
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      reason: "BELOW_FLOOR",
      attemptedPricePaise: 100,
      source: "checkout",
    });
  });

  it("lets a normal order through at the DB price, never a client price", async () => {
    const p = await product();
    const user = await newUser();
    await cartWith(user.id, p.small, 2);

    const result = await placeOrder(user.id, {
      ...body(),
      pricePaise: 1, // ignored: prices come from the DB
      totalPaise: 1,
    });

    expect(result).toMatchObject({ ok: true, status: "PAID" });
    expect(await stockOf(p.small)).toBe(8);
    const order = await db.order.findFirstOrThrow({
      where: { userId: user.id },
      include: { items: true },
    });
    expect(order.totalPaise).toBe(34900 * 2);
    expect(order.items[0]!.unitPricePaise).toBe(34900);
    expect(await db.priceAlert.count({ where: { variantId: p.small } })).toBe(
      0,
    );
  });

  it("blocks the first subscription order and skips a due cron order below the floor", async () => {
    const p = await product();
    const user = await newUser();
    const now = new Date("2027-03-10T03:00:00Z");
    const ok = await subscribe(
      user.id,
      { ...body(), variantId: p.small, grind: "FILTER", quantity: 1 },
      { now: () => now },
    );
    expect(ok).toMatchObject({ ok: true });
    expect(await stockOf(p.small)).toBe(9);

    await setPrice(p.small, 100, 100);
    const sub = await db.subscription.findFirstOrThrow({
      where: { userId: user.id },
    });
    await db.subscription.update({
      where: { id: sub.id },
      data: { nextRunAt: new Date("2027-04-10T03:00:00Z") },
    });
    const summary = await runDueSubscriptions(new Date("2027-04-10T04:00:00Z"));
    expect(summary.ordered).toBe(0);
    const after = await db.subscription.findUniqueOrThrow({
      where: { id: sub.id },
    });
    expect(after.lastResult).toBe(SKIPPED_PRICE_CHECK);
    expect(await stockOf(p.small)).toBe(9);
    expect(
      await db.priceAlert.count({
        where: { variantId: p.small, source: "subscription" },
      }),
    ).toBe(1);

    const other = await newUser();
    const blocked = await subscribe(
      other.id,
      { ...body(), variantId: p.small, grind: "FILTER", quantity: 1 },
      { now: () => now },
    );
    expect(blocked).toMatchObject({ ok: false, error: "price_blocked" });
    expect(await stockOf(p.small)).toBe(9);
    expect(await db.subscription.count({ where: { userId: other.id } })).toBe(
      0,
    );
  });

  it("refuses a floor above the price in the DB (CHECK)", async () => {
    const p = await product();
    await expect(
      db.productVariant.update({
        where: { id: p.small },
        data: { minPricePaise: 40000 },
      }),
    ).rejects.toThrow(/product_variant_min_price_check/);
  });
});
