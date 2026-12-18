/**
 * Cron idempotency gate (PLAN.md 7e: two runs in one month = one order).
 *
 *   npm run gate:cron -- <base-url>
 *
 * In the database the site uses (localhost → DATABASE_URL_TEST, anything else → DATABASE_URL) it
 * creates an e2e+…@example.com user, an e2e-cron- coffee (stock 5) and an ACTIVE subscription that
 * is already due. It then calls GET <base-url>/api/cron/subscriptions:
 *   1. without a secret (expects 401),
 *   2. with `Authorization: Bearer $CRON_SECRET` twice (expects 200 both times),
 * and checks there is exactly ONE order for the subscription and stock dropped by exactly one.
 * Everything it created is deleted at the end, and the leftover counts are printed (all 0).
 * CRON_SECRET comes from .env and is never printed.
 *
 * Note: a live run is a real cron run, so any other subscription that is due is ordered too
 * (exactly as the daily job would).
 */
import { randomUUID } from "node:crypto";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}

type Db = (typeof import("../src/lib/db"))["db"];

const isLocal = (base: string) =>
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base);

async function connect(base: string): Promise<Db> {
  if (isLocal(base)) {
    const testUrl = process.env.DATABASE_URL_TEST;
    if (!testUrl) throw new Error("DATABASE_URL_TEST is not set.");
    process.env.DATABASE_URL = testUrl;
    process.env.DIRECT_URL = testUrl;
  }
  const { db } = await import("../src/lib/db");
  if (isLocal(base)) {
    const { assertTestDatabase } = await import("../tests/support/test-db");
    await assertTestDatabase(db);
  }
  return db;
}

async function main() {
  const base = (process.argv[2] ?? "").replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base))
    throw new Error("Usage: npm run gate:cron -- <base-url>");
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error("CRON_SECRET is not set in .env.");

  const db = await connect(base);
  const stamp = randomUUID().slice(0, 8);
  const email = `e2e+cron-${stamp}@example.com`;
  const slug = `e2e-cron-${stamp}`;
  let ok = false;
  try {
    const user = await db.user.create({
      data: { email, passwordHash: "not-used", name: "E2E cron" },
      select: { id: true },
    });
    const origin = "India, Automated Test Estate";
    const product = await db.product.create({
      data: {
        slug,
        name: `E2E Cron Coffee ${stamp}`,
        type: "COFFEE",
        roastLevel: "MEDIUM",
        origin,
        originCountries: ["India"],
        description:
          "Automated-test product, created and deleted by the cron gate. Not for sale.",
        tasteNotes: ["chocolate", "nutty"],
        imageUrl: "/products/_placeholder-coffee-medium.svg",
        brewWaterMl: 250,
        brewTempC: 93,
        brewTimeSec: 240,
        variants: {
          create: [
            {
              sizeGrams: 100,
              pricePaise: 34900,
              minPricePaise: 17450,
              stock: 5,
            },
            {
              sizeGrams: 250,
              pricePaise: 79900,
              minPricePaise: 39950,
              stock: 5,
            },
          ],
        },
      },
      select: { variants: { where: { sizeGrams: 100 }, select: { id: true } } },
    });
    const variantId = product.variants[0]!.id;
    const now = Date.now();
    const sub = await db.subscription.create({
      data: {
        userId: user.id,
        variantId,
        grind: "FILTER",
        quantity: 1,
        fullName: "E2E Cron",
        phone: "9876543210",
        line1: "1 Test Street",
        city: "Bengaluru",
        state: "Karnataka",
        pincode: "560001",
        // Started a month ago today, so its next run is due now.
        createdAt: new Date(now - 31 * 86_400_000),
        nextRunAt: new Date(now - 60_000),
      },
      select: { id: true },
    });

    const url = `${base}/api/cron/subscriptions`;
    const noSecret = await fetch(url);
    const wrong = await fetch(url, {
      headers: { authorization: "Bearer not-the-secret" },
    });
    const run = async () => {
      const started = Date.now();
      const res = await fetch(url, {
        headers: { authorization: `Bearer ${secret}` },
      });
      const body: unknown = await res.json().catch(() => null);
      return { status: res.status, ms: Date.now() - started, body };
    };
    const first = await run();
    const second = await run();

    const orders = await db.order.findMany({
      where: { idempotencyKey: { startsWith: `sub:${sub.id}:` } },
      select: { idempotencyKey: true, status: true },
    });
    const { stock } = await db.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { stock: true },
    });
    const after = await db.subscription.findUniqueOrThrow({
      where: { id: sub.id },
      select: { lastResult: true, nextRunAt: true },
    });

    console.log(`target: ${base}`);
    console.log(
      `no secret → ${noSecret.status}; wrong secret → ${wrong.status}`,
    );
    console.log(
      `run 1 → ${first.status} in ${first.ms} ms ${JSON.stringify(first.body)}`,
    );
    console.log(
      `run 2 → ${second.status} in ${second.ms} ms ${JSON.stringify(second.body)}`,
    );
    console.log(
      `orders for the subscription: ${orders.length} (${orders.map((o) => `${o.idempotencyKey.replace(sub.id, "<id>")} ${o.status}`).join(", ")})`,
    );
    console.log(`stock 100 g: 5 → ${stock}`);
    console.log(
      `subscription: lastResult "${after.lastResult}", nextRunAt ${after.nextRunAt.toISOString()}`,
    );
    ok =
      noSecret.status === 401 &&
      wrong.status === 401 &&
      first.status === 200 &&
      second.status === 200 &&
      orders.length === 1 &&
      orders[0]?.status === "PAID" &&
      stock === 4 &&
      after.nextRunAt.getTime() > now;
    console.log(
      `GATE cron idempotency (2 runs = 1 order): ${ok ? "PASS" : "FAIL"}`,
    );
  } finally {
    const users = await db.user.findMany({
      where: { email },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await db.subscription.deleteMany({ where: { userId: { in: ids } } });
    await db.order.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.product.deleteMany({ where: { slug } });
    const [u, p, o, s] = await Promise.all([
      db.user.count({ where: { email } }),
      db.product.count({ where: { slug } }),
      db.order.count({ where: { user: { email } } }),
      db.subscription.count({ where: { user: { email } } }),
    ]);
    console.log(
      `cleanup → left: users ${u}, products ${p}, orders ${o}, subscriptions ${s}`,
    );
    await db.$disconnect();
  }
  if (!ok) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "cron gate failed");
  process.exitCode = 1;
});
