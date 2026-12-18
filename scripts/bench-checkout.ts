/**
 * Checkout benchmarks (PLAN.md Phase 4).
 *
 *   npm run bench:checkout -- race <base-url>
 *     Gate: 20 parallel checkouts over HTTP against a pack with stock 5, 20 distinct users.
 *     Expects exactly 5 × 200 (PAID) and 15 × 409 (out of stock), stock 0 at the end and never
 *     below 0 while it runs, and exactly 5 orders. Locally it refuses anything but the TEST
 *     database (bench- data, the server must run on it). Against production it uses its own
 *     e2e- product (stock 5) and e2e+…@example.com users, so no real stock is touched, and
 *     deletes them (orders first) at the end.
 *
 *   npm run bench:checkout -- latency <base-url> [--requests 30] [--p95 1000]
 *     Checkout latency: 3 users each add a pack and check out with the 4242 test card, over and
 *     over (3 warm-up checkouts are excluded). Works against production without touching real
 *     data: it creates its own e2e- product and e2e+…@example.com users and deletes them (orders
 *     first) at the end.
 *
 * Database: localhost → DATABASE_URL_TEST, anything else → DATABASE_URL. Credentials and session
 * tokens are never printed.
 */
import { randomUUID } from "node:crypto";
import { percentile } from "./lib/bench-args";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}

const USAGE =
  "Usage: npm run bench:checkout -- race <local-base-url> | latency <base-url> [--requests 30] [--p95 1000]";

type Db = (typeof import("../src/lib/db"))["db"];

function isLocal(base: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base);
}

function option(args: string[], name: string, fallback: number): number {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  const value = Number(args[index + 1]);
  if (!Number.isInteger(value) || value <= 0)
    throw new Error(`${name} needs a positive whole number.`);
  return value;
}

function checkoutBody() {
  return {
    fullName: "Bench Test",
    phone: "9876543210",
    line1: "1 Test Street",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
    cardNumber: "4242424242424242",
    expiry: "12/30",
    cvc: "123",
    idempotencyKey: randomUUID(),
  };
}

async function post(base: string, path: string, token: string, body: unknown) {
  const started = performance.now();
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `bb_session=${token}`,
    },
    body: JSON.stringify(body),
  });
  await response.arrayBuffer();
  return { status: response.status, ms: performance.now() - started };
}

async function createProduct(db: Db, slug: string, stock: number) {
  const product = await db.product.create({
    data: {
      slug,
      name: `Benchmark Tea ${slug}`,
      type: "TEA",
      origin: "India, Benchmark Estate",
      originCountries: ["India"],
      description:
        "Automated benchmark product, created and deleted by a script. Not for sale.",
      tasteNotes: ["malty", "honey"],
      imageUrl: "/products/assam-ctc.svg",
      brewWaterMl: 200,
      brewTempC: 95,
      brewTimeSec: 240,
      variants: {
        create: [
          { sizeGrams: 100, pricePaise: 29900, minPricePaise: 14950, stock },
          { sizeGrams: 250, pricePaise: 64900, minPricePaise: 32450, stock: 0 },
        ],
      },
    },
    select: {
      id: true,
      variants: { where: { sizeGrams: 100 }, select: { id: true } },
    },
  });
  return { productId: product.id, variantId: product.variants[0]!.id };
}

async function createUsers(
  db: Db,
  emailFor: (i: number) => string,
  count: number,
) {
  const { createSession } = await import("../src/server/auth/session");
  const users: { id: string; token: string }[] = [];
  for (let i = 0; i < count; i++) {
    const user = await db.user.create({
      data: {
        email: emailFor(i),
        passwordHash: "bench-not-used",
        role: "USER",
      },
      select: { id: true },
    });
    users.push({ id: user.id, token: (await createSession(user.id)).token });
  }
  return users;
}

async function cleanup(db: Db, userIds: string[], productId: string | null) {
  const orders = await db.order.deleteMany({
    where: { userId: { in: userIds } },
  });
  const users = await db.user.deleteMany({ where: { id: { in: userIds } } });
  const products = productId
    ? await db.product.deleteMany({ where: { id: productId } })
    : { count: 0 };
  console.log(
    `Cleanup: removed ${orders.count} order(s), ${users.count} user(s) (carts and sessions cascade), ${products.count} product(s).`,
  );
}

async function race(base: string, db: Db): Promise<boolean> {
  const local = isLocal(base);
  if (local) {
    const { assertTestDatabase } = await import("../tests/support/test-db");
    await assertTestDatabase(db);
  }
  // Locally: bench- data on the test DB. Production: e2e- data with its own stock.
  const [productPrefix, emailPrefix] = local
    ? ["bench-", "bench+"]
    : ["e2e-", "e2e+"];
  const stamp = `${Date.now()}-${randomUUID().slice(0, 6)}`;
  const { productId, variantId } = await createProduct(
    db,
    `${productPrefix}race-${stamp}`,
    5,
  );
  const users = await createUsers(
    db,
    (i) => `${emailPrefix}race-${stamp}-${i}@example.com`,
    20,
  );
  try {
    for (const user of users) {
      const cart = await db.cart.create({
        data: { userId: user.id },
        select: { id: true },
      });
      await db.cartItem.create({
        data: { cartId: cart.id, variantId, quantity: 1 },
      });
    }

    // Watch the stock while the race runs.
    let minStock = Number.POSITIVE_INFINITY;
    let watching = true;
    const watcher = (async () => {
      while (watching) {
        const row = await db.productVariant.findUniqueOrThrow({
          where: { id: variantId },
          select: { stock: true },
        });
        minStock = Math.min(minStock, row.stock);
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    })();

    const started = performance.now();
    const results = await Promise.all(
      users.map((user) =>
        post(base, "/api/checkout", user.token, checkoutBody()),
      ),
    );
    const wallMs = performance.now() - started;
    watching = false;
    await watcher;

    const stock = (
      await db.productVariant.findUniqueOrThrow({
        where: { id: variantId },
        select: { stock: true },
      })
    ).stock;
    minStock = Math.min(minStock, stock);
    const orders = await db.order.findMany({
      where: { userId: { in: users.map((u) => u.id) } },
      select: { status: true, _count: { select: { items: true } } },
    });
    const byStatus = (code: number) =>
      results.filter((r) => r.status === code).length;
    const latencies = results.map((r) => r.ms).sort((a, b) => a - b);
    const summary = {
      "parallel checkouts": results.length,
      "200 PAID": byStatus(200),
      "409 out of stock": byStatus(409),
      "other statuses": results.length - byStatus(200) - byStatus(409),
      "orders in DB": orders.length,
      "PAID orders": orders.filter((o) => o.status === "PAID").length,
      "orders without exactly 1 line": orders.filter(
        (o) => o._count.items !== 1,
      ).length,
      "final stock": stock,
      "lowest stock seen": minStock,
      "wall time (ms)": Math.round(wallMs),
      "slowest request (ms)": Math.round(latencies.at(-1) ?? 0),
    };
    console.table(summary);
    return (
      byStatus(200) === 5 &&
      byStatus(409) === 15 &&
      orders.length === 5 &&
      summary["PAID orders"] === 5 &&
      summary["orders without exactly 1 line"] === 0 &&
      stock === 0 &&
      minStock >= 0
    );
  } finally {
    await cleanup(
      db,
      users.map((u) => u.id),
      productId,
    );
  }
}

async function latency(base: string, db: Db, args: string[]): Promise<boolean> {
  const requests = option(args, "--requests", 30);
  const p95Limit = option(args, "--p95", 1000);
  const stamp = `${Date.now()}-${randomUUID().slice(0, 6)}`;
  const { productId, variantId } = await createProduct(
    db,
    `e2e-bench-${stamp}`,
    requests + 50,
  );
  const users = await createUsers(
    db,
    (i) => `e2e+bench-${stamp}-${i}@example.com`,
    3,
  );
  const timings: number[] = [];
  const failures: number[] = [];
  const warmUp = 3;
  let done = 0;
  try {
    // Each user repeats add-to-cart → checkout; the three users run in parallel.
    await Promise.all(
      users.map(async (user) => {
        while (done < requests + warmUp) {
          const index = done++;
          const added = await post(base, "/api/cart/items", user.token, {
            variantId,
            quantity: 1,
          });
          if (added.status !== 201) {
            failures.push(added.status);
            continue;
          }
          const paid = await post(
            base,
            "/api/checkout",
            user.token,
            checkoutBody(),
          );
          if (paid.status !== 200) failures.push(paid.status);
          else if (index >= warmUp) timings.push(paid.ms);
        }
      }),
    );
    timings.sort((a, b) => a - b);
    const p95 = percentile(timings, 95);
    console.table({
      "POST /api/checkout": {
        requests: timings.length,
        "p50 (ms)": Math.round(percentile(timings, 50)),
        "p95 (ms)": Math.round(p95),
        "p99 (ms)": Math.round(percentile(timings, 99)),
        "max (ms)": Math.round(timings.at(-1) ?? 0),
        failures: failures.length,
      },
    });
    if (failures.length > 0)
      console.error(`Non-success statuses: ${failures.join(", ")}`);
    return failures.length === 0 && p95 <= p95Limit;
  } finally {
    await cleanup(
      db,
      users.map((u) => u.id),
      productId,
    );
  }
}

async function main() {
  const [mode, rawBase, ...rest] = process.argv.slice(2);
  const base = rawBase?.replace(/\/+$/, "");
  if (!base || (mode !== "race" && mode !== "latency")) throw new Error(USAGE);
  if (isLocal(base)) {
    const testUrl = process.env.DATABASE_URL_TEST;
    if (!testUrl)
      throw new Error(
        "DATABASE_URL_TEST is not set (local runs use the test DB).",
      );
    process.env.DATABASE_URL = testUrl;
    process.env.DIRECT_URL = testUrl;
  }
  const { db } = await import("../src/lib/db");
  try {
    const passed =
      mode === "race" ? await race(base, db) : await latency(base, db, rest);
    console.log(passed ? "PASS" : "FAIL");
    if (!passed) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
