import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { GET as cron } from "@/app/api/cron/subscriptions/route";
import { POST as cancelRoute } from "@/app/api/subscriptions/[id]/cancel/route";
import { POST as subscribeRoute } from "@/app/api/subscriptions/route";
import { db } from "@/lib/db";
import {
  addMonth,
  SKIPPED_OUT_OF_STOCK,
  subscriptionOrderKey,
} from "@/lib/subscriptions";
import {
  listActiveSubscriptions,
  runDueSubscriptions,
} from "@/server/subscriptions";
import { TEST_EMAIL_PATTERNS, deleteTestUsers } from "../support/test-db";
import { call, createTestProduct, newUser, type TestProduct } from "./helpers";

// revalidateTag needs a Next.js request scope; record the calls instead.
const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidateTag,
}));

const stamp = randomUUID().slice(0, 8);
const SECRET = `it-cron-${randomUUID()}`;
const ADDRESS = {
  fullName: "IT Subscriber",
  phone: "9876543210",
  line1: "1 Test Street",
  city: "Bengaluru",
  state: "Karnataka",
  pincode: "560001",
};
const CARD = { cardNumber: "4242 4242 4242 4242", expiry: "12/30", cvc: "123" };
const ORIGIN = "http://localhost";

let n = 0;
/** A fresh product per test, so stock assertions never depend on another test. */
async function product(
  opts: Parameters<typeof createTestProduct>[1] = {},
): Promise<TestProduct> {
  n += 1;
  return createTestProduct(`it-${stamp}-sub-${n}`, opts);
}

async function stockOf(variantId: string): Promise<number> {
  const row = await db.productVariant.findUniqueOrThrow({
    where: { id: variantId },
    select: { stock: true },
  });
  return row.stock;
}

async function subscribeVia(
  token: string,
  body: Record<string, unknown>,
): Promise<ReturnType<typeof call>> {
  return call(subscribeRoute, "/api/subscriptions", {
    method: "POST",
    token,
    origin: ORIGIN,
    body: { ...ADDRESS, ...CARD, ...body },
  });
}

async function subscribed(
  variantId: string,
  extra: Record<string, unknown> = { grind: "FILTER" },
) {
  const user = await newUser();
  const res = await subscribeVia(user.token, { variantId, ...extra });
  expect(res.status).toBe(201);
  const id = String(res.json.subscriptionId);
  const sub = await db.subscription.findUniqueOrThrow({ where: { id } });
  return { user, id, sub };
}

function cronCall(authorization?: string) {
  return call(cron, "/api/cron/subscriptions", {
    headers: authorization ? { authorization } : {},
  });
}

/** Runs the cron route as Vercel would, with the clock set to `at`. */
async function cronAt(at: Date) {
  vi.setSystemTime(at);
  return cronCall(`Bearer ${SECRET}`);
}

const ordersFor = (id: string) =>
  db.order.findMany({
    where: { idempotencyKey: { startsWith: `sub:${id}:` } },
    select: { idempotencyKey: true, status: true, totalPaise: true },
    orderBy: { createdAt: "asc" },
  });

beforeAll(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
});

afterEach(async () => {
  vi.useRealTimers();
  // Each test's subscriptions stop here, so a later cron run (with a clock months ahead) never
  // orders for them: tests don't depend on each other.
  await db.subscription.updateMany({
    where: { user: { email: { endsWith: "@example.test" } } },
    data: { status: "CANCELLED" },
  });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
  await db.product.deleteMany({
    where: { slug: { startsWith: `it-${stamp}-sub-` } },
  });
});

describe("POST /api/subscriptions", () => {
  it("subscribes and places the first PAID order at once (stock drops, next run +1 month)", async () => {
    const p = await product();
    const before = await stockOf(p.large);
    const user = await newUser();
    const res = await subscribeVia(user.token, {
      variantId: p.large,
      grind: "ESPRESSO",
      quantity: 2,
    });
    expect(res.status).toBe(201);
    const id = String(res.json.subscriptionId);

    const sub = await db.subscription.findUniqueOrThrow({ where: { id } });
    expect(sub.status).toBe("ACTIVE");
    expect(sub.userId).toBe(user.id);
    expect(sub.quantity).toBe(2);
    expect(sub.grind).toBe("ESPRESSO");
    expect(sub.nextRunAt.toISOString()).toBe(
      addMonth(sub.createdAt).toISOString(),
    );

    const orders = await ordersFor(id);
    expect(orders).toEqual([
      {
        idempotencyKey: subscriptionOrderKey(id, sub.createdAt),
        status: "PAID",
        totalPaise: 79900 * 2,
      },
    ]);
    const order = await db.order.findUniqueOrThrow({
      where: { id: String(res.json.orderId) },
      select: { items: true, userId: true },
    });
    expect(order.userId).toBe(user.id);
    expect(order.items).toMatchObject([
      { sizeGrams: 250, grind: "ESPRESSO", unitPricePaise: 79900, quantity: 2 },
    ]);
    expect(await stockOf(p.large)).toBe(before - 2);
  });

  it("rejects a coffee subscription without a grind (nothing created, stock unchanged)", async () => {
    const p = await product();
    const user = await newUser();
    const res = await subscribeVia(user.token, { variantId: p.small });
    expect(res.status).toBe(400);
    expect(res.json.fieldErrors).toMatchObject({
      grind: "Choose a grind for this coffee.",
    });
    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0);
    expect(await stockOf(p.small)).toBe(20);
  });

  it("rejects a tea subscription with a grind", async () => {
    const p = await product({ type: "TEA" });
    const user = await newUser();
    const res = await subscribeVia(user.token, {
      variantId: p.small,
      grind: "FILTER",
    });
    expect(res.status).toBe(400);
    expect(res.json.fieldErrors).toMatchObject({
      grind: "Tea doesn't take a grind.",
    });
  });

  it("accepts a tea subscription without a grind", async () => {
    const p = await product({ type: "TEA" });
    const { sub } = await subscribed(p.small, {});
    expect(sub.grind).toBeNull();
  });

  it("a double submit creates one subscription and one order", async () => {
    const p = await product();
    const user = await newUser();
    const body = { variantId: p.small, grind: "FILTER" };
    const [a, b] = await Promise.all([
      subscribeVia(user.token, body),
      subscribeVia(user.token, body),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.json.subscriptionId).toBe(b.json.subscriptionId);
    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(1);
    expect(await ordersFor(String(a.json.subscriptionId))).toHaveLength(1);
    expect(await stockOf(p.small)).toBe(19);
  });

  it("a declined card creates nothing", async () => {
    const p = await product();
    const user = await newUser();
    const res = await subscribeVia(user.token, {
      variantId: p.small,
      grind: "FILTER",
      cardNumber: "4000 0000 0000 0002",
    });
    expect(res.status).toBe(402);
    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.order.count({ where: { userId: user.id } })).toBe(0);
    expect(await stockOf(p.small)).toBe(20);
  });

  it("not enough stock: 409 and nothing created", async () => {
    const p = await product({ stock: { small: 1, large: 0 } });
    const user = await newUser();
    const res = await subscribeVia(user.token, {
      variantId: p.small,
      grind: "FILTER",
      quantity: 2,
    });
    expect(res.status).toBe(409);
    expect(res.json.error).toBe("out_of_stock");
    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0);
    expect(await stockOf(p.small)).toBe(1);
  });

  it("a hidden product can't be subscribed to (404)", async () => {
    const p = await product({ isActive: false });
    const user = await newUser();
    const res = await subscribeVia(user.token, {
      variantId: p.small,
      grind: "FILTER",
    });
    expect(res.status).toBe(404);
  });

  it("needs a login (401) and a same-site request (403)", async () => {
    const p = await product();
    const anon = await call(subscribeRoute, "/api/subscriptions", {
      method: "POST",
      origin: ORIGIN,
      body: { ...ADDRESS, ...CARD, variantId: p.small, grind: "FILTER" },
    });
    expect(anon.status).toBe(401);
    const user = await newUser();
    const cross = await call(subscribeRoute, "/api/subscriptions", {
      method: "POST",
      token: user.token,
      origin: "https://evil.example",
      body: { ...ADDRESS, ...CARD, variantId: p.small, grind: "FILTER" },
    });
    expect(cross.status).toBe(403);
  });
});

describe("listing and cancelling", () => {
  it("users see only their own subscriptions", async () => {
    const p = await product();
    const a = await subscribed(p.small);
    const b = await subscribed(p.large);
    const listA = await listActiveSubscriptions(a.user.id);
    const listB = await listActiveSubscriptions(b.user.id);
    expect(listA.map((s) => s.id)).toEqual([a.id]);
    expect(listB.map((s) => s.id)).toEqual([b.id]);
  });

  it("another user can't cancel my subscription (404, still ACTIVE)", async () => {
    const p = await product();
    const mine = await subscribed(p.small);
    const other = await newUser();
    const res = await call(
      cancelRoute,
      `/api/subscriptions/${mine.id}/cancel`,
      {
        method: "POST",
        token: other.token,
        origin: ORIGIN,
        params: { id: mine.id },
      },
    );
    expect(res.status).toBe(404);
    const row = await db.subscription.findUniqueOrThrow({
      where: { id: mine.id },
    });
    expect(row.status).toBe("ACTIVE");
  });

  it("a cancelled subscription is not listed", async () => {
    const p = await product();
    const mine = await subscribed(p.small);
    const res = await call(
      cancelRoute,
      `/api/subscriptions/${mine.id}/cancel`,
      {
        method: "POST",
        token: mine.user.token,
        origin: ORIGIN,
        params: { id: mine.id },
      },
    );
    expect(res.status).toBe(200);
    expect(await listActiveSubscriptions(mine.user.id)).toEqual([]);
  });

  it("cancel needs a login and a well-formed id", async () => {
    const anon = await call(cancelRoute, "/api/subscriptions/x/cancel", {
      method: "POST",
      origin: ORIGIN,
      params: { id: "x" },
    });
    expect(anon.status).toBe(401);
    const user = await newUser();
    const bad = await call(cancelRoute, "/api/subscriptions/x/cancel", {
      method: "POST",
      token: user.token,
      origin: ORIGIN,
      params: { id: "../../x" },
    });
    expect(bad.status).toBe(404);
  });
});

describe("GET /api/cron/subscriptions (mocked date)", () => {
  it("answers 401 without the secret, with a wrong one, or when none is configured", async () => {
    expect((await cronCall()).status).toBe(401);
    expect((await cronCall("Bearer wrong")).status).toBe(401);
    expect((await cronCall(SECRET)).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await cronCall("Bearer ")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", SECRET);
  });

  it("a due subscription gets one PAID order and stock drops; a second run that month creates nothing; next month creates a new one", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const p = await product();
    const { id, sub } = await subscribed(p.small);
    expect(await stockOf(p.small)).toBe(19);

    // Not due yet: the day before the next run.
    const early = await cronAt(new Date(sub.nextRunAt.getTime() - 86_400_000));
    expect(early.status).toBe(200);
    expect(await ordersFor(id)).toHaveLength(1);

    const firstRun = new Date(sub.nextRunAt.getTime() + 60_000);
    const run1 = await cronAt(firstRun);
    expect(run1.status).toBe(200);
    expect(run1.json.ordered).toBeGreaterThanOrEqual(1);
    let orders = await ordersFor(id);
    expect(orders).toHaveLength(2);
    expect(orders[1]).toMatchObject({
      idempotencyKey: subscriptionOrderKey(id, sub.nextRunAt),
      status: "PAID",
    });
    expect(await stockOf(p.small)).toBe(18);

    // Same month, later that day: nothing new.
    await cronAt(new Date(firstRun.getTime() + 3_600_000));
    expect(await ordersFor(id)).toHaveLength(2);
    expect(await stockOf(p.small)).toBe(18);

    const after1 = await db.subscription.findUniqueOrThrow({ where: { id } });
    expect(after1.lastResult).toBe("Order placed");
    expect(after1.nextRunAt.toISOString()).toBe(
      addMonth(sub.nextRunAt).toISOString(),
    );

    // Next month.
    await cronAt(new Date(after1.nextRunAt.getTime() + 60_000));
    orders = await ordersFor(id);
    expect(orders).toHaveLength(3);
    expect(orders[2].idempotencyKey).toBe(
      subscriptionOrderKey(id, after1.nextRunAt),
    );
    expect(await stockOf(p.small)).toBe(17);
  });

  it("two runs at the same moment still create one order", async () => {
    const p = await product();
    const { id, sub } = await subscribed(p.small);
    const at = new Date(sub.nextRunAt.getTime() + 60_000);
    await Promise.all([runDueSubscriptions(at), runDueSubscriptions(at)]);
    expect(await ordersFor(id)).toHaveLength(2); // the first order + this month's
    expect(await stockOf(p.small)).toBe(18);
  });

  it("out of stock: skipped and marked, stock untouched (never below 0), next run +1 month", async () => {
    const p = await product({ stock: { small: 1, large: 0 } });
    const { id, sub } = await subscribed(p.small);
    expect(await stockOf(p.small)).toBe(0);

    const at = new Date(sub.nextRunAt.getTime() + 60_000);
    const summary = await runDueSubscriptions(at);
    expect(summary.skipped).toBeGreaterThanOrEqual(1);
    expect(await ordersFor(id)).toHaveLength(1); // only the first order
    expect(await stockOf(p.small)).toBe(0);

    const row = await db.subscription.findUniqueOrThrow({ where: { id } });
    expect(row.lastResult).toBe(SKIPPED_OUT_OF_STOCK);
    expect(row.lastRunAt?.toISOString()).toBe(at.toISOString());
    expect(row.nextRunAt.toISOString()).toBe(
      addMonth(sub.nextRunAt).toISOString(),
    );
    expect(row.status).toBe("ACTIVE");
  });

  it("a product hidden since subscribing: skipped the same way", async () => {
    const p = await product();
    const { id, sub } = await subscribed(p.small);
    await db.product.update({
      where: { id: p.id },
      data: { isActive: false },
    });
    await runDueSubscriptions(new Date(sub.nextRunAt.getTime() + 60_000));
    expect(await ordersFor(id)).toHaveLength(1);
    expect(await stockOf(p.small)).toBe(19);
    const row = await db.subscription.findUniqueOrThrow({ where: { id } });
    expect(row.lastResult).toBe(SKIPPED_OUT_OF_STOCK);
  });

  it("cancelled subscriptions are ignored", async () => {
    const p = await product();
    const { id, sub } = await subscribed(p.small);
    await db.subscription.update({
      where: { id },
      data: { status: "CANCELLED" },
    });
    await runDueSubscriptions(new Date(sub.nextRunAt.getTime() + 60_000));
    expect(await ordersFor(id)).toHaveLength(1);
    expect(await stockOf(p.small)).toBe(19);
    const row = await db.subscription.findUniqueOrThrow({ where: { id } });
    expect(row.lastRunAt?.toISOString()).toBe(sub.lastRunAt?.toISOString());
  });
});
