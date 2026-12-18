import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as applyRoute } from "@/app/api/cart/coupon/route";
import { db } from "@/lib/db";
import { placeOrder } from "@/server/checkout";
import { TEST_EMAIL_PATTERNS, deleteTestUsers } from "../support/test-db";
import { call, createTestProduct, newUser, type TestProduct } from "./helpers";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidateTag,
}));

const stamp = randomUUID().slice(0, 8);
const PCT = `ITP${stamp
  .slice(0, 6)
  .toUpperCase()
  .replace(/[^A-Z0-9]/g, "X")}`;
const MIN = `ITM${stamp
  .slice(0, 6)
  .toUpperCase()
  .replace(/[^A-Z0-9]/g, "X")}`;
const HUGE = `ITH${stamp
  .slice(0, 6)
  .toUpperCase()
  .replace(/[^A-Z0-9]/g, "X")}`;
let n = 0;
const product = () =>
  createTestProduct(`it-${stamp}-coupon-${++n}`, {
    stock: { small: 10, large: 10 },
  });

async function cart(p: TestProduct, quantity: number) {
  const user = await newUser();
  await db.cart.create({
    data: {
      userId: user.id,
      items: { create: [{ variantId: p.small, grind: "FILTER", quantity }] },
    },
  });
  return user;
}
const apply = (token: string, code: string) =>
  call(applyRoute, "/api/cart/coupon", {
    method: "POST",
    body: { code },
    token,
    origin: "http://localhost",
  });
const checkout = (userId: string) =>
  placeOrder(userId, {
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

beforeAll(async () => {
  await db.coupon.createMany({
    data: [
      { code: PCT, description: "IT 10%", type: "PERCENT", value: 10 },
      {
        code: MIN,
        description: "IT ₹100 off ≥ ₹999",
        type: "FLAT",
        value: 10000,
        minOrderPaise: 99900,
      },
      { code: HUGE, description: "IT 90%", type: "PERCENT", value: 90 },
    ],
  });
});
afterAll(async () => {
  await db.coupon.deleteMany({ where: { code: { in: [PCT, MIN, HUGE] } } });
  await db.priceAlert.deleteMany({
    where: { productName: { startsWith: `IT it-${stamp}-coupon-` } },
  });
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
  await db.product.deleteMany({
    where: { slug: { startsWith: `it-${stamp}-coupon-` } },
  });
});

describe("coupons", () => {
  it("a valid coupon's discount is on the order (server maths)", async () => {
    const p = await product();
    const user = await cart(p, 2); // 2 × ₹349 = ₹698
    expect((await apply(user.token, PCT.toLowerCase())).status).toBe(200);
    const result = await checkout(user.id);
    expect(result).toMatchObject({ ok: true });
    const order = await db.order.findFirstOrThrow({
      where: { userId: user.id },
    });
    expect(order).toMatchObject({
      couponCode: PCT,
      discountPaise: 6980,
      totalPaise: 69800 - 6980,
    });
    expect(
      (await db.cart.findUniqueOrThrow({ where: { userId: user.id } }))
        .couponCode,
    ).toBeNull();
  });

  it("rejects an unknown code and an order under the minimum", async () => {
    const p = await product();
    const user = await cart(p, 1);
    const bad = await apply(user.token, "NOPE999");
    expect(bad.status).toBe(400);
    expect(bad.json.message).toBe("This code isn't valid");
    const under = await apply(user.token, MIN);
    expect(under.status).toBe(400);
    expect(under.json.message).toBe("Add ₹650 more to use this code");
  });

  it("re-checks at checkout: a coupon turned off after applying fails the order", async () => {
    const p = await product();
    const user = await cart(p, 1);
    const code = `ITO${stamp
      .slice(0, 5)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "X")}`;
    await db.coupon.create({
      data: { code, description: "IT off", type: "FLAT", value: 5000 },
    });
    expect((await apply(user.token, code)).status).toBe(200);
    await db.coupon.update({ where: { code }, data: { active: false } });
    expect(await checkout(user.id)).toMatchObject({
      ok: false,
      error: "coupon_invalid",
    });
    expect(
      (await db.productVariant.findUniqueOrThrow({ where: { id: p.small } }))
        .stock,
    ).toBe(10);
    await db.coupon.delete({ where: { code } });
  });

  it("priceGuard still decides: a 90% coupon is blocked (discount over 70%)", async () => {
    const p = await product();
    const user = await cart(p, 1);
    expect((await apply(user.token, HUGE)).status).toBe(200);
    expect(await checkout(user.id)).toMatchObject({
      ok: false,
      error: "price_blocked",
    });
    expect(await db.order.count({ where: { userId: user.id } })).toBe(0);
    expect(
      (await db.productVariant.findUniqueOrThrow({ where: { id: p.small } }))
        .stock,
    ).toBe(10);
  });
});
