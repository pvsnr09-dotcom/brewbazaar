/**
 * Admin benchmarks (PLAN.md Phase 5 gate).
 *
 *   npm run bench:admin -- visible <base-url> [--runs 5]
 *     Gate: a new product is visible on the store within 5 s of saving. Each run creates a product
 *     through POST /api/admin/products (the admin form's API) and then polls /products?q=<name>
 *     and /products/<slug> every 250 ms until both show it. Reports the save time and the time
 *     from the save's response until the store showed it.
 *
 *   npm run bench:admin -- list <base-url> [--requests 20] [--p95 1000]
 *     Gate: the admin product list loads in < 1 s. GET /admin/products with an admin session,
 *     3 warm-up requests excluded, one request at a time.
 *
 * Both create a bench+…@example.com ADMIN and e2e- products in the database the site uses
 * (localhost → DATABASE_URL_TEST, anything else → DATABASE_URL) and delete them at the end.
 * Session tokens are never printed.
 */
import { randomUUID } from "node:crypto";
import { percentile } from "./lib/bench-args";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}

const USAGE =
  "Usage: npm run bench:admin -- visible <base-url> [--runs 5] | list <base-url> [--requests 20] [--p95 1000]";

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

async function createAdmin(db: Db, stamp: string) {
  const { createSession } = await import("../src/server/auth/session");
  const user = await db.user.create({
    data: {
      email: `bench+${stamp}-admin@example.com`,
      passwordHash: "not-used",
      role: "ADMIN",
    },
    select: { id: true },
  });
  return { id: user.id, token: (await createSession(user.id)).token };
}

function productForm(name: string, slug: string) {
  return {
    name,
    slug,
    type: "TEA",
    origin: "India, Bench Estate",
    description: "Benchmark product, created and deleted by bench:admin.",
    tasteNotes: ["floral", "honey"],
    roastLevel: "",
    imageUrl: "",
    brewWaterMl: "200",
    brewTempC: "85",
    brewTimeSec: "180",
    price100: "301",
    stock100: "5",
    price250: "701",
    stock250: "5",
  };
}

async function visible(base: string, db: Db, runs: number) {
  const stamp = `${Date.now()}-${randomUUID().slice(0, 4)}`;
  const admin = await createAdmin(db, stamp);
  const rows: Record<string, string | number>[] = [];
  try {
    for (let run = 1; run <= runs; run++) {
      const word = `benchvis${Date.now()}`;
      const name = `E2E Bench ${word}`;
      const slug = `e2e-bench-${word}`;
      const started = performance.now();
      const response = await fetch(`${base}/api/admin/products`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `bb_session=${admin.token}`,
        },
        body: JSON.stringify(productForm(name, slug)),
      });
      await response.arrayBuffer();
      const saveMs = performance.now() - started;
      if (response.status !== 201)
        throw new Error(`Save failed with ${response.status}`);

      const savedAt = performance.now();
      let listMs: number | null = null;
      let pageMs: number | null = null;
      while (performance.now() - savedAt < 20_000) {
        if (listMs === null) {
          const html = await (
            await fetch(`${base}/products?q=${word}`, { cache: "no-store" })
          ).text();
          if (html.includes(`data-product-slug="${slug}"`))
            listMs = performance.now() - savedAt;
        }
        if (pageMs === null) {
          const page = await fetch(`${base}/products/${slug}`, {
            cache: "no-store",
          });
          const html = await page.text();
          if (page.status === 200 && html.includes(name))
            pageMs = performance.now() - savedAt;
        }
        if (listMs !== null && pageMs !== null) break;
        await sleep(250);
      }
      rows.push({
        run,
        "save (ms)": Math.round(saveMs),
        "in /products search after (ms)":
          listMs === null ? "NOT SEEN" : Math.round(listMs),
        "own page after (ms)":
          pageMs === null ? "NOT SEEN" : Math.round(pageMs),
      });
    }
  } finally {
    await cleanup(db, admin.id, stamp);
  }
  console.table(rows);
  const worst = Math.max(
    ...rows
      .flatMap((r) => [
        r["in /products search after (ms)"],
        r["own page after (ms)"],
      ])
      .map((v) => (typeof v === "number" ? v : Infinity)),
  );
  console.log(
    `Worst time to visible: ${worst === Infinity ? "never" : `${worst} ms`} (gate < 5000 ms)`,
  );
  if (!(worst < 5000)) process.exitCode = 1;
}

async function list(base: string, db: Db, requests: number, p95Max: number) {
  const stamp = `${Date.now()}-${randomUUID().slice(0, 4)}`;
  const admin = await createAdmin(db, stamp);
  const times: number[] = [];
  let failures = 0;
  try {
    for (let i = 0; i < requests + 3; i++) {
      const started = performance.now();
      const response = await fetch(`${base}/admin/products`, {
        headers: { cookie: `bb_session=${admin.token}` },
        redirect: "manual",
      });
      const html = await response.text();
      const ms = performance.now() - started;
      const ok =
        response.status === 200 &&
        html.includes('data-testid="admin-products"');
      if (!ok) failures++;
      if (i >= 3) times.push(ms);
    }
  } finally {
    await cleanup(db, admin.id, stamp);
  }
  times.sort((a, b) => a - b);
  const p50 = Math.round(percentile(times, 50));
  const p95 = Math.round(percentile(times, 95));
  const p99 = Math.round(percentile(times, 99));
  console.table([
    {
      url: `${base}/admin/products`,
      requests: times.length,
      p50,
      p95,
      p99,
      failures,
    },
  ]);
  console.log(`Gate: p95 < ${p95Max} ms (full page, HTML streamed to the end)`);
  if (failures > 0 || p95 >= p95Max) process.exitCode = 1;
}

async function cleanup(db: Db, adminId: string, stamp: string) {
  const products = await db.product.deleteMany({
    where: { slug: { startsWith: "e2e-bench-benchvis" } },
  });
  const users = await db.user.deleteMany({ where: { id: adminId } });
  console.log(
    `Cleanup (${stamp}): removed ${products.count} product(s), ${users.count} user(s) (sessions cascade).`,
  );
}

async function main() {
  const [mode, base, ...rest] = process.argv.slice(2);
  if (!base || (mode !== "visible" && mode !== "list")) throw new Error(USAGE);
  const url = base.replace(/\/+$/, "");
  const db = await connect(url);
  try {
    if (mode === "visible") await visible(url, db, option(rest, "--runs", 5));
    else
      await list(
        url,
        db,
        option(rest, "--requests", 20),
        option(rest, "--p95", 1000),
      );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
