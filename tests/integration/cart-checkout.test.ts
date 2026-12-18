import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { GET as cartCount } from "@/app/api/cart/count/route";
import {
  DELETE as removeItem,
  PATCH as patchItem,
} from "@/app/api/cart/items/[id]/route";
import { POST as addItem } from "@/app/api/cart/items/route";
import { GET as getCartRoute } from "@/app/api/cart/route";
import { POST as checkout } from "@/app/api/checkout/route";
import { GET as getOrderRoute } from "@/app/api/orders/[id]/route";
import { db } from "@/lib/db";
import { originCountries } from "@/lib/origin";
import { SESSION_COOKIE, createSession } from "@/server/auth/session";
import { placeOrder } from "@/server/checkout";
import { TEST_EMAIL_PATTERNS, deleteTestUsers } from "../support/test-db";

// revalidateTag needs a Next.js request scope; record the calls instead.
const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidateTag,
}));

const stamp = randomUUID().slice(0, 8);
const PREFIX = `it-${stamp}`;

type Product = { id: string; slug: string; small: string; large: string };
let coffee: Product;
let tea: Product;
let hidden: Product;

async function createProduct(
  kind: "coffee" | "tea" | "hidden",
  stock: { small: number; large: number },
): Promise<Product> {
  const isCoffee = kind !== "tea";
  const origin = "India, Integration Test Estate";
  const product = await db.product.create({
    data: {
      slug: `${PREFIX}-${kind}`,
      name: `IT ${kind} ${stamp}`,
      type: isCoffee ? "COFFEE" : "TEA",
      roastLevel: isCoffee ? "MEDIUM" : null,
      origin,
      originCountries: originCountries(origin),
      description: "Integration-test product.",
      tasteNotes: ["nutty", "caramel"],
      imageUrl: "/products/chikmagalur.svg",
      brewWaterMl: 250,
      brewTempC: 93,
      brewTimeSec: 240,
      isActive: kind !== "hidden",
      variants: {
        create: [
          {
            sizeGrams: 100,
            pricePaise: 34900,
            minPricePaise: 17450,
            stock: stock.small,
          },
          {
            sizeGrams: 250,
            pricePaise: 79900,
            minPricePaise: 39950,
            stock: stock.large,
          },
        ],
      },
    },
    select: {
      id: true,
      slug: true,
      variants: { select: { id: true, sizeGrams: true } },
    },
  });
  const id = (size: number) =>
    product.variants.find((v) => v.sizeGrams === size)!.id;
  return { id: product.id, slug: product.slug, small: id(100), large: id(250) };
}

/** A throwaway tea for one test; returns the product id and its pack ids. */
async function createTempTea(suffix: string) {
  const product = await db.product.create({
    data: {
      slug: `${PREFIX}-${suffix}`,
      name: `IT ${suffix} ${stamp}`,
      type: "TEA",
      origin: "India",
      originCountries: ["India"],
      description: "Integration-test product.",
      tasteNotes: ["floral", "honey"],
      imageUrl: "/products/chikmagalur.svg",
      brewWaterMl: 200,
      brewTempC: 90,
      brewTimeSec: 180,
      variants: {
        create: [
          { sizeGrams: 100, pricePaise: 29900, minPricePaise: 14950, stock: 5 },
          { sizeGrams: 250, pricePaise: 59900, minPricePaise: 29950, stock: 5 },
        ],
      },
    },
    select: { id: true, variants: { select: { id: true, sizeGrams: true } } },
  });
  const pack = (size: number) =>
    product.variants.find((v) => v.sizeGrams === size)!.id;
  return { id: product.id, small: pack(100), large: pack(250) };
}

const testEmail = () => `it+${randomUUID().slice(0, 12)}@example.test`;

/** A USER created directly in the DB, with a session token for the cookie. */
async function newUser() {
  const user = await db.user.create({
    data: { email: testEmail(), passwordHash: "not-used", role: "USER" },
    select: { id: true },
  });
  const { token } = await createSession(user.id);
  return { id: user.id, token };
}

type Handler = (
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) => Promise<Response>;

async function call(
  handler: Handler | ((request: NextRequest) => Promise<Response>),
  route: string,
  {
    method = "GET",
    body,
    token,
    origin,
    id,
  }: {
    method?: string;
    body?: unknown;
    token?: string;
    origin?: string;
    id?: string;
  } = {},
) {
  const headers: Record<string, string> = { host: "localhost" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.cookie = `${SESSION_COOKIE}=${token}`;
  if (origin) headers.origin = origin;
  const request = new NextRequest(`http://localhost${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await (handler as Handler)(request, {
    params: Promise.resolve({ id: id ?? "" }),
  });
  const text = await response.text();
  return { status: response.status, text, json: text ? JSON.parse(text) : {} };
}

const add = (token: string | undefined, body: unknown, origin?: string) =>
  call(addItem, "/api/cart/items", { method: "POST", body, token, origin });

function checkoutBody(overrides: Record<string, unknown> = {}) {
  return {
    fullName: "Asha Rao",
    phone: "+91 98765 43210",
    line1: "12 MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
    cardNumber: "4242 4242 4242 4242",
    expiry: "12/30",
    cvc: "123",
    idempotencyKey: randomUUID(),
    ...overrides,
  };
}

const pay = (token: string, overrides: Record<string, unknown> = {}) =>
  call(checkout, "/api/checkout", {
    method: "POST",
    body: checkoutBody(overrides),
    token,
  });

const stockOf = async (variantId: string) =>
  (
    await db.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { stock: true },
    })
  ).stock;

const setStock = (variantId: string, stock: number) =>
  db.productVariant.update({ where: { id: variantId }, data: { stock } });

const cartLines = (userId: string) =>
  db.cartItem.findMany({
    where: { cart: { userId } },
    select: { variantId: true, grind: true, quantity: true },
  });

const orderCount = (userId: string) => db.order.count({ where: { userId } });

beforeAll(async () => {
  coffee = await createProduct("coffee", { small: 10, large: 5 });
  tea = await createProduct("tea", { small: 10, large: 10 });
  hidden = await createProduct("hidden", { small: 10, large: 10 });
});

beforeEach(async () => {
  revalidateTag.mockClear();
  // Each test sets the stock it needs; start every test from the same values.
  await setStock(coffee.small, 10);
  await setStock(coffee.large, 5);
  await setStock(tea.small, 10);
  await setStock(tea.large, 10);
});

afterAll(async () => {
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local); // orders first, then users
  await db.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await db.$disconnect();
});

describe("cart API", () => {
  it("requires a session (401) and refuses cross-site requests (403)", async () => {
    expect((await add(undefined, { variantId: tea.small })).status).toBe(401);
    const { token } = await newUser();
    expect(
      (await add(token, { variantId: tea.small }, "https://evil.example"))
        .status,
    ).toBe(403);
    expect((await call(getCartRoute, "/api/cart")).status).toBe(401);
  });

  it("rejects a coffee line without a grind with 400", async () => {
    const { id, token } = await newUser();
    const response = await add(token, { variantId: coffee.large });
    expect(response.status).toBe(400);
    expect(response.json.error).toBe("grind_required");
    expect(await cartLines(id)).toHaveLength(0);
  });

  it("rejects a tea line with a grind with 400", async () => {
    const { id, token } = await newUser();
    const response = await add(token, {
      variantId: tea.small,
      grind: "FILTER",
    });
    expect(response.status).toBe(400);
    expect(response.json.error).toBe("grind_not_allowed");
    expect(await cartLines(id)).toHaveLength(0);
  });

  it("answers 404 for an unknown pack and for a hidden product", async () => {
    const { token } = await newUser();
    expect(
      (await add(token, { variantId: "cmnotarealvariant000000000" })).status,
    ).toBe(404);
    expect((await add(token, { variantId: hidden.small })).status).toBe(404);
  });

  it("rejects bad input with field errors", async () => {
    const { token } = await newUser();
    const response = await add(token, { variantId: tea.small, quantity: 0 });
    expect(response.status).toBe(400);
    expect(response.json.fieldErrors).toHaveProperty("quantity");
  });

  it("merges identical lines and keeps different grinds apart", async () => {
    const { id, token } = await newUser();
    expect(
      (await add(token, { variantId: coffee.large, grind: "ESPRESSO" })).status,
    ).toBe(201);
    expect(
      (await add(token, { variantId: coffee.large, grind: "ESPRESSO" })).status,
    ).toBe(201);
    expect(
      (await add(token, { variantId: coffee.large, grind: "FILTER" })).status,
    ).toBe(201);
    const lines = await cartLines(id);
    expect(lines).toHaveLength(2);
    expect(lines.find((l) => l.grind === "ESPRESSO")?.quantity).toBe(2);
    expect(lines.find((l) => l.grind === "FILTER")?.quantity).toBe(1);
    const count = await call(cartCount, "/api/cart/count", { token });
    expect(count.json).toEqual({ count: 3 });
  });

  it("never lets a line go above the stock (add, merge and update)", async () => {
    const { token } = await newUser();
    const tooMany = await add(token, {
      variantId: coffee.large,
      grind: "FILTER",
      quantity: 6,
    });
    expect(tooMany.status).toBe(400);
    expect(tooMany.json.error).toBe("exceeds_stock");

    const first = await add(token, {
      variantId: coffee.large,
      grind: "FILTER",
      quantity: 4,
    });
    expect(first.status).toBe(201);
    const merged = await add(token, {
      variantId: coffee.large,
      grind: "FILTER",
      quantity: 2,
    });
    expect(merged.status).toBe(400);
    expect(merged.json.message).toContain("already have 4");

    const lineId: string = first.json.line.id;
    const update = await call(patchItem, `/api/cart/items/${lineId}`, {
      method: "PATCH",
      body: { quantity: 6 },
      token,
      id: lineId,
    });
    expect(update.status).toBe(400);
    const ok = await call(patchItem, `/api/cart/items/${lineId}`, {
      method: "PATCH",
      body: { quantity: 5 },
      token,
      id: lineId,
    });
    expect(ok.status).toBe(200);
    expect(ok.json.line.quantity).toBe(5);
  });

  it("takes the price from the database, never from the request", async () => {
    const { token } = await newUser();
    const response = await add(token, {
      variantId: tea.large,
      quantity: 1,
      pricePaise: 1,
    });
    expect(response.json.line.unitPricePaise).toBe(79900);
    const cart = await call(getCartRoute, "/api/cart", { token });
    expect(cart.json.cart.subtotalPaise).toBe(79900);
  });

  it("can't change or remove another user's line (404)", async () => {
    const owner = await newUser();
    const intruder = await newUser();
    const created = await add(owner.token, { variantId: tea.small });
    const lineId: string = created.json.line.id;
    const patch = await call(patchItem, `/api/cart/items/${lineId}`, {
      method: "PATCH",
      body: { quantity: 2 },
      token: intruder.token,
      id: lineId,
    });
    expect(patch.status).toBe(404);
    const del = await call(removeItem, `/api/cart/items/${lineId}`, {
      method: "DELETE",
      token: intruder.token,
      id: lineId,
    });
    expect(del.status).toBe(404);
    expect(await cartLines(owner.id)).toHaveLength(1);

    const own = await call(removeItem, `/api/cart/items/${lineId}`, {
      method: "DELETE",
      token: owner.token,
      id: lineId,
    });
    expect(own.status).toBe(204);
    expect(await cartLines(owner.id)).toHaveLength(0);
  });

  it("keeps the cart across sessions (a new login sees the same lines)", async () => {
    const { id, token } = await newUser();
    await add(token, { variantId: tea.small, quantity: 2 });
    const { token: secondSession } = await createSession(id);
    const cart = await call(getCartRoute, "/api/cart", {
      token: secondSession,
    });
    expect(cart.json.cart.itemCount).toBe(2);
  });
});

describe("checkout", () => {
  it("is blocked with an empty cart (400) and creates no order", async () => {
    const { id, token } = await newUser();
    const response = await pay(token);
    expect(response.status).toBe(400);
    expect(response.json.error).toBe("empty_cart");
    expect(await orderCount(id)).toBe(0);
  });

  it("A user places an order and the stock for that pack drops (that pack only)", async () => {
    const { id, token } = await newUser();
    await add(token, {
      variantId: coffee.large,
      grind: "ESPRESSO",
      quantity: 2,
    });
    const before = {
      small: await stockOf(coffee.small),
      large: await stockOf(coffee.large),
    };

    const response = await pay(token, { totalPaise: 1 });
    expect(response.status).toBe(200);
    expect(response.json).toMatchObject({ status: "PAID", replayed: false });

    expect(await stockOf(coffee.large)).toBe(before.large - 2);
    expect(await stockOf(coffee.small)).toBe(before.small); // the other pack is unchanged
    expect(await cartLines(id)).toHaveLength(0); // the cart is emptied

    const order = await db.order.findUniqueOrThrow({
      where: { id: response.json.orderId },
      include: { items: true },
    });
    expect(order).toMatchObject({
      userId: id,
      status: "PAID",
      totalPaise: 2 * 79900,
    });
    expect(order.paymentRef).toMatch(/^mock_ok_/);
    expect(order.items).toEqual([
      expect.objectContaining({
        productName: `IT coffee ${stamp}`,
        sizeGrams: 250,
        grind: "ESPRESSO",
        unitPricePaise: 79900,
        quantity: 2,
      }),
    ]);
    // Card details are never stored.
    expect(JSON.stringify(order)).not.toMatch(/4242|12\/30/);
    // The catalogue caches for the product are expired.
    expect(revalidateTag).toHaveBeenCalledWith("products", { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith(`product:${coffee.slug}`, {
      expire: 0,
    });
  });

  it("a declined card records a FAILED order and leaves stock and cart unchanged", async () => {
    const { id, token } = await newUser();
    await add(token, { variantId: tea.small, quantity: 3 });
    const before = await stockOf(tea.small);

    const response = await pay(token, { cardNumber: "4000 0000 0000 0002" });
    expect(response.status).toBe(402);
    expect(response.json.error).toBe("card_declined");

    expect(await stockOf(tea.small)).toBe(before);
    expect(await cartLines(id)).toEqual([
      { variantId: tea.small, grind: null, quantity: 3 },
    ]);
    const order = await db.order.findUniqueOrThrow({
      where: { id: response.json.orderId },
    });
    expect(order.status).toBe("FAILED");
    expect(order.paymentRef).toMatch(/^mock_declined_/);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("any other card number is rejected without creating an order", async () => {
    const { id, token } = await newUser();
    await add(token, { variantId: tea.small });
    const response = await pay(token, { cardNumber: "4111 1111 1111 1111" });
    expect(response.status).toBe(400);
    expect(response.json.fieldErrors.cardNumber).toMatch(/test card/i);
    expect(response.text).not.toContain("4111");
    expect(await orderCount(id)).toBe(0);
  });

  it("rejects an expired card and a bad address with field errors", async () => {
    const { token } = await newUser();
    await add(token, { variantId: tea.small });
    const response = await pay(token, {
      expiry: "01/20",
      pincode: "123",
      phone: "12",
    });
    expect(response.status).toBe(400);
    expect(Object.keys(response.json.fieldErrors).sort()).toEqual([
      "expiry",
      "phone",
      "pincode",
    ]);
  });

  it("the same idempotency key twice creates one order", async () => {
    const { id, token } = await newUser();
    await add(token, { variantId: tea.large });
    const key = randomUUID();
    const first = await pay(token, { idempotencyKey: key });
    const second = await pay(token, { idempotencyKey: key });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.json).toMatchObject({
      orderId: first.json.orderId,
      replayed: true,
    });
    expect(await orderCount(id)).toBe(1);
  });

  it("a double submit (two requests at once, same key) creates one order and one stock decrement", async () => {
    const { id, token } = await newUser();
    await add(token, { variantId: tea.large, quantity: 2 });
    const before = await stockOf(tea.large);
    const key = randomUUID();
    const [a, b] = await Promise.all([
      pay(token, { idempotencyKey: key }),
      pay(token, { idempotencyKey: key }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.json.orderId).toBe(b.json.orderId);
    expect(await orderCount(id)).toBe(1);
    expect(await stockOf(tea.large)).toBe(before - 2);
  });

  it("someone else's idempotency key can't be used to read their order", async () => {
    const owner = await newUser();
    const other = await newUser();
    await add(owner.token, { variantId: tea.small });
    await add(other.token, { variantId: tea.small });
    const key = randomUUID();
    const first = await pay(owner.token, { idempotencyKey: key });
    const reuse = await pay(other.token, { idempotencyKey: key });
    expect(first.status).toBe(200);
    expect(reuse.status).toBe(409);
    expect(reuse.json.error).toBe("already_submitted");
    expect(reuse.text).not.toContain(first.json.orderId);
  });

  it("short stock fails the whole order, names the item, and changes nothing", async () => {
    const { id, token } = await newUser();
    await add(token, { variantId: tea.small, quantity: 1 });
    await add(token, { variantId: coffee.large, grind: "FILTER", quantity: 3 });
    await setStock(coffee.large, 2); // dropped after it went into the cart

    const response = await pay(token);
    expect(response.status).toBe(409);
    expect(response.json.error).toBe("out_of_stock");
    expect(response.json.message).toContain(
      `IT coffee ${stamp} (250 g): only 2 left`,
    );
    expect(await orderCount(id)).toBe(0);
    expect(await cartLines(id)).toHaveLength(2);
    expect(await stockOf(coffee.large)).toBe(2);
    expect(await stockOf(tea.small)).toBe(10);
  });

  it("counts two grinds of the same pack against the same stock", async () => {
    const { id, token } = await newUser();
    await add(token, { variantId: coffee.large, grind: "FILTER", quantity: 3 });
    await add(token, {
      variantId: coffee.large,
      grind: "ESPRESSO",
      quantity: 2,
    });
    await setStock(coffee.large, 4);
    const response = await pay(token);
    expect(response.status).toBe(409);
    expect(await orderCount(id)).toBe(0);
    expect(await stockOf(coffee.large)).toBe(4);
  });

  it("refuses a cart line whose product was hidden after it was added", async () => {
    const { id, token } = await newUser();
    const temp = await createTempTea("temp");
    await add(token, { variantId: temp.small });
    await db.product.update({
      where: { id: temp.id },
      data: { isActive: false },
    });

    const response = await pay(token);
    expect(response.status).toBe(409);
    expect(response.json.error).toBe("unavailable");
    expect(await orderCount(id)).toBe(0);
  });
});

describe("orders API", () => {
  it("another user's order, or a missing one, is 404; the owner gets it", async () => {
    const owner = await newUser();
    const other = await newUser();
    await add(owner.token, { variantId: tea.small });
    const { json } = await pay(owner.token);
    const orderId: string = json.orderId;

    const mine = await call(getOrderRoute, `/api/orders/${orderId}`, {
      token: owner.token,
      id: orderId,
    });
    expect(mine.status).toBe(200);
    expect(mine.json.order.lines[0].productName).toBe(`IT tea ${stamp}`);

    const theirs = await call(getOrderRoute, `/api/orders/${orderId}`, {
      token: other.token,
      id: orderId,
    });
    expect(theirs.status).toBe(404);
    expect(theirs.text).not.toContain("IT tea");

    const missing = await call(
      getOrderRoute,
      "/api/orders/cmdoesnotexist00000000000",
      {
        token: owner.token,
        id: "cmdoesnotexist00000000000",
      },
    );
    expect(missing.status).toBe(404);
    expect(
      (await call(getOrderRoute, `/api/orders/${orderId}`, { id: orderId }))
        .status,
    ).toBe(401);
  });

  it("order history renders from snapshots after the product is deleted", async () => {
    const { token } = await newUser();
    const temp = await createTempTea("gone");
    await add(token, { variantId: temp.large });
    const { json } = await pay(token);
    await db.product.delete({ where: { id: temp.id } });

    const order = await call(getOrderRoute, `/api/orders/${json.orderId}`, {
      token,
      id: json.orderId,
    });
    expect(order.status).toBe(200);
    expect(order.json.order.lines[0]).toMatchObject({
      productName: `IT gone ${stamp}`,
      sizeGrams: 250,
      unitPricePaise: 59900,
      productSlug: null,
    });
  });
});

describe("gate: 20 parallel checkouts on a pack with stock 5", () => {
  it("produces exactly 5 PAID orders; stock ends at 0 and never goes negative", async () => {
    await setStock(coffee.small, 5);
    const users = await Promise.all(
      Array.from({ length: 20 }, () => newUser()),
    );
    for (const user of users)
      await add(user.token, { variantId: coffee.small, grind: "WHOLE_BEAN" });

    const results = await Promise.all(
      users.map((user) => placeOrder(user.id, checkoutBody())),
    );

    const paid = results.filter((r) => r.ok);
    const failed = results.filter((r) => !r.ok);
    expect(paid).toHaveLength(5);
    expect(failed).toHaveLength(15);
    for (const result of failed) {
      expect(result).toMatchObject({ status: 409, error: "out_of_stock" });
    }
    expect(await stockOf(coffee.small)).toBe(0);

    // No partial orders: exactly 5 orders exist for these users, each with its one line.
    const orders = await db.order.findMany({
      where: { userId: { in: users.map((u) => u.id) } },
      include: { items: true },
    });
    expect(orders).toHaveLength(5);
    expect(
      orders.every((o) => o.status === "PAID" && o.items.length === 1),
    ).toBe(true);
    // The 15 who missed out still have their cart line.
    const losers = users.filter((u) => !orders.some((o) => o.userId === u.id));
    const lines = await db.cartItem.count({
      where: { cart: { userId: { in: losers.map((u) => u.id) } } },
    });
    expect(lines).toBe(15);
  }, 60_000);
});
