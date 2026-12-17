/**
 * Seed idempotency benchmark, against the TEST database only.
 * Runs the default (create-only) seed twice and fails if the data changes between runs or if
 * either run takes more than 15 s (wall time, including the Prisma CLI start-up).
 *
 * Usage: npm run bench:seed
 */
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

const MAX_SECONDS = 15;

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}
const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) {
  console.error("DATABASE_URL_TEST is not set.");
  process.exit(1);
}
// The shared client and the seed subprocess both use the test database.
process.env.DATABASE_URL = testUrl;
process.env.DIRECT_URL = testUrl; // the seed subprocess must not see the main DB either

async function snapshot(db: PrismaClient) {
  const [products, teas, coffees, variants, outOfStock, users, rows] =
    await Promise.all([
      db.product.count(),
      db.product.count({ where: { type: "TEA" } }),
      db.product.count({ where: { type: "COFFEE" } }),
      db.productVariant.count(),
      db.productVariant.count({ where: { stock: 0 } }),
      db.user.count(),
      db.productVariant.findMany({
        select: {
          sizeGrams: true,
          pricePaise: true,
          stock: true,
          product: { select: { slug: true } },
        },
        orderBy: [{ product: { slug: "asc" } }, { sizeGrams: "asc" }],
      }),
    ]);
  // Fingerprint of every pack's price and stock, so a changed value (not just a count) is caught.
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(rows))
    .digest("hex")
    .slice(0, 12);
  return { products, teas, coffees, variants, outOfStock, users, fingerprint };
}

function timedSeed(): number {
  const started = performance.now();
  execSync("npx prisma db seed", { env: process.env, stdio: "pipe" });
  return (performance.now() - started) / 1000;
}

async function main() {
  const { db } = await import("../src/lib/db");
  try {
    const [row] = await db.$queryRaw<
      { current_database: string }[]
    >`SELECT current_database()`;
    if (row?.current_database !== "brewbazaar_test") {
      throw new Error(
        `Refusing to run: connected to "${row?.current_database}", expected "brewbazaar_test".`,
      );
    }

    const first = timedSeed();
    const afterFirst = await snapshot(db);
    const second = timedSeed();
    const afterSecond = await snapshot(db);

    const identical =
      JSON.stringify(afterFirst) === JSON.stringify(afterSecond);
    const fastEnough = first <= MAX_SECONDS && second <= MAX_SECONDS;
    console.table([
      { run: 1, seconds: Number(first.toFixed(1)), ...afterFirst },
      { run: 2, seconds: Number(second.toFixed(1)), ...afterSecond },
    ]);
    console.log(`Identical after both runs: ${identical ? "yes" : "NO"}`);
    console.log(
      `Both runs within ${MAX_SECONDS} s: ${fastEnough ? "yes" : "NO"}`,
    );
    if (!identical || !fastEnough) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
