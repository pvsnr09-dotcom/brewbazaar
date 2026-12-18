import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PATCH as trackingRoute } from "@/app/api/admin/orders/[id]/route";
import { POST as statusRoute } from "@/app/api/admin/orders/[id]/status/route";
import { POST as cancelRoute } from "@/app/api/orders/[id]/cancel/route";
import { GET as orderRoute } from "@/app/api/orders/[id]/route";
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
const ORIGIN = "http://localhost";
let n = 0;
async function product(): Promise<TestProduct> {
  n += 1;
  return createTestProduct(`it-${stamp}-track-${n}`, {
    stock: { small: 10, large: 10 },
  });
}
const stockOf = async (id: string) =>
  (await db.productVariant.findUniqueOrThrow({ where: { id } })).stock;

/** A real PAID order through checkout: 3 × 100 g (stock 10 → 7). */
async function order(p: TestProduct) {
  const user = await newUser();
  await db.cart.create({
    data: {
      userId: user.id,
      items: { create: [{ variantId: p.small, grind: "FILTER", quantity: 3 }] },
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
  if (!result.ok) throw new Error(`checkout failed: ${result.error}`);
  return { user, orderId: result.orderId };
}

const advance = (id: string, next: string, token: string) =>
  call(statusRoute, `/api/admin/orders/${id}/status`, {
    method: "POST",
    body: { next },
    token,
    origin: ORIGIN,
    params: { id },
  });
const cancel = (id: string, token: string) =>
  call(cancelRoute, `/api/orders/${id}/cancel`, {
    method: "POST",
    token,
    origin: ORIGIN,
    params: { id },
  });

afterAll(async () => {
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
  await db.product.deleteMany({
    where: { slug: { startsWith: `it-${stamp}-track-` } },
  });
});

describe("order tracking", () => {
  it("starts PLACED with a timeline event and moves forward one step at a time only", async () => {
    const admin = await newUser("ADMIN");
    const { orderId } = await order(await product());
    expect(
      await db.orderStatusEvent.findMany({
        where: { orderId },
        select: { status: true },
      }),
    ).toEqual([{ status: "PLACED" }]);

    expect((await advance(orderId, "SHIPPED", admin.token)).status).toBe(409); // skip
    expect((await advance(orderId, "PLACED", admin.token)).status).toBe(409); // backwards
    expect((await advance(orderId, "CANCELLED", admin.token)).status).toBe(409);
    expect((await advance(orderId, "PACKED", admin.token)).status).toBe(200);
    expect((await advance(orderId, "PACKED", admin.token)).status).toBe(409); // double click
    expect((await advance(orderId, "PLACED", admin.token)).status).toBe(409);
    for (const next of ["SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"])
      expect((await advance(orderId, next, admin.token)).status).toBe(200);
    const events = await db.orderStatusEvent.findMany({
      where: { orderId },
      orderBy: { at: "asc" },
    });
    expect(events.map((e) => e.status)).toEqual([
      "PLACED",
      "PACKED",
      "SHIPPED",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
    expect(events[1]!.byUserId).toBe(admin.id);
  });

  it("cancel restores the exact pack's stock exactly once", async () => {
    const p = await product();
    const { user, orderId } = await order(p);
    expect(await stockOf(p.small)).toBe(7);

    const first = await cancel(orderId, user.token);
    expect(first.status).toBe(200);
    expect(first.json).toMatchObject({ status: "CANCELLED", changed: true });
    expect(await stockOf(p.small)).toBe(10);
    expect(await stockOf(p.large)).toBe(10);

    const second = await cancel(orderId, user.token);
    expect(second.status).toBe(200);
    expect(second.json).toMatchObject({ changed: false });
    expect(await stockOf(p.small)).toBe(10);
    const row = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(row).toMatchObject({
      status: "PAID",
      fulfilmentStatus: "CANCELLED",
    });

    const admin = await newUser("ADMIN");
    expect((await advance(orderId, "PACKED", admin.token)).status).toBe(409);
  });

  it("two cancels at once restore stock once", async () => {
    const p = await product();
    const { user, orderId } = await order(p);
    await Promise.all([
      cancel(orderId, user.token),
      cancel(orderId, user.token),
    ]);
    expect(await stockOf(p.small)).toBe(10);
  });

  it("blocks cancelling after PACKED", async () => {
    const p = await product();
    const admin = await newUser("ADMIN");
    const { user, orderId } = await order(p);
    await advance(orderId, "PACKED", admin.token);
    const res = await cancel(orderId, user.token);
    expect(res.status).toBe(409);
    expect(await stockOf(p.small)).toBe(7);
  });

  it("another user can't cancel or view the order (404)", async () => {
    const p = await product();
    const { orderId } = await order(p);
    const other = await newUser();
    expect((await cancel(orderId, other.token)).status).toBe(404);
    const view = await call(orderRoute, `/api/orders/${orderId}`, {
      token: other.token,
      params: { id: orderId },
    });
    expect(view.status).toBe(404);
    expect(await stockOf(p.small)).toBe(7);
  });

  it("a non-admin can't change the status or the courier details", async () => {
    const { user, orderId } = await order(await product());
    expect((await advance(orderId, "PACKED", user.token)).status).toBe(403);
    const patch = await call(trackingRoute, `/api/admin/orders/${orderId}`, {
      method: "PATCH",
      body: { courierName: "Blue Dart", trackingNumber: "BD123456" },
      token: user.token,
      origin: ORIGIN,
      params: { id: orderId },
    });
    expect(patch.status).toBe(403);
    const row = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(row).toMatchObject({
      fulfilmentStatus: "PLACED",
      courierName: null,
    });
  });

  it("an admin saves courier details; bad tracking numbers are rejected", async () => {
    const admin = await newUser("ADMIN");
    const { orderId } = await order(await product());
    const save = (body: unknown) =>
      call(trackingRoute, `/api/admin/orders/${orderId}`, {
        method: "PATCH",
        body,
        token: admin.token,
        origin: ORIGIN,
        params: { id: orderId },
      });
    expect(
      (await save({ courierName: "Blue Dart", trackingNumber: "no spaces!" }))
        .status,
    ).toBe(400);
    expect(
      (await save({ courierName: "Blue Dart", trackingNumber: "BD-123456" }))
        .status,
    ).toBe(200);
    const row = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(row).toMatchObject({
      courierName: "Blue Dart",
      trackingNumber: "BD-123456",
    });
  });
});
