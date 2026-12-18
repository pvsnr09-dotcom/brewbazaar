import { execSync } from "node:child_process";
import { Prisma } from "@prisma/client";
import { products } from "../../prisma/seed-data/products";
import type { Db } from "../../src/lib/db";

export const TEST_DATABASE_NAME = "brewbazaar_test";

/** Slug prefixes of products that tests create and delete (never used by the seed). */
export const TEST_PRODUCT_PREFIXES = ["it-", "e2e-"] as const;

/** Emails used by automated tests. Only accounts matching these may ever be deleted by tests. */
export const TEST_EMAIL_PATTERNS = {
  /** Integration/smoke tests: it+…@example.test, smoke+…@example.test */
  local: /^(it|smoke)\+[a-z0-9-]+@example\.test$/,
  /** E2E and benchmarks (also used against production): e2e+…@example.com, bench+…@example.com */
  shared: /^(e2e|bench)\+[a-z0-9-]+@example\.com$/,
};

/** Throws unless the client is connected to the test database. Call before touching any data. */
export async function assertTestDatabase(db: Db): Promise<void> {
  const [row] = await db.$queryRaw<
    { current_database: string }[]
  >`SELECT current_database()`;
  if (row?.current_database !== TEST_DATABASE_NAME) {
    throw new Error(
      `Refusing to touch test data: connected to "${row?.current_database}", expected "${TEST_DATABASE_NAME}".`,
    );
  }
}

function run(command: string) {
  try {
    execSync(command, { env: process.env, stdio: "pipe", encoding: "utf8" });
  } catch (error) {
    const output = (error as { stdout?: string; stderr?: string }) ?? {};
    throw new Error(
      `"${command}" failed:\n${output.stdout ?? ""}${output.stderr ?? ""}`,
    );
  }
}

/** Deletes test accounts: their orders first (Order → User is RESTRICT), then the users (carts
 *  and sessions cascade). Returns how many users were removed. */
export async function deleteTestUsers(
  db: Db,
  pattern: RegExp,
): Promise<number> {
  const candidates = await db.user.findMany({
    where: {
      email: {
        endsWith:
          pattern === TEST_EMAIL_PATTERNS.local
            ? "@example.test"
            : "@example.com",
      },
    },
    select: { id: true, email: true },
  });
  const ids = candidates.filter((u) => pattern.test(u.email)).map((u) => u.id);
  if (ids.length === 0) return 0;
  await db.order.deleteMany({ where: { userId: { in: ids } } });
  const { count } = await db.user.deleteMany({ where: { id: { in: ids } } });
  return count;
}

/**
 * Prepares brewbazaar_test for a run (integration tests and local E2E):
 * 1. refuse unless DATABASE_URL and DIRECT_URL both point at the test database,
 * 2. apply migrations, 3. seed in sync mode so text and prices match the seed file,
 * 4. reset what the seed never touches (isActive, stock), and clear auth state left by earlier
 *    runs (test accounts and their orders, sessions, rate-limit counters, test products), so
 *    every run starts the same.
 */
export async function prepareTestDatabase(): Promise<void> {
  // `migrate deploy` connects through DIRECT_URL, which the guard query below can't see,
  // so require it to be the very same (test) URL before running any migration.
  if (
    !process.env.DATABASE_URL ||
    process.env.DIRECT_URL !== process.env.DATABASE_URL
  ) {
    throw new Error(
      "Refusing to prepare: DIRECT_URL must equal DATABASE_URL (the test database).",
    );
  }
  const { db } = await import("../../src/lib/db");
  try {
    await assertTestDatabase(db);
    run("npx prisma migrate deploy");
    run("npx prisma db seed -- --sync");

    await db.product.updateMany({
      where: { slug: { in: products.map((p) => p.slug) } },
      data: { isActive: true },
    });
    const rows = products.flatMap((p) =>
      p.variants.map(
        (v) => Prisma.sql`(${p.slug}, ${v.sizeGrams}::int, ${v.stock}::int)`,
      ),
    );
    await db.$executeRaw`
      UPDATE "product_variant" AS pv
      SET "stock" = seed.stock
      FROM (VALUES ${Prisma.join(rows)}) AS seed(slug, size_grams, stock)
      JOIN "product" AS p ON p."slug" = seed.slug
      WHERE pv."product_id" = p."id" AND pv."size_grams" = seed.size_grams`;

    await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
    await deleteTestUsers(db, TEST_EMAIL_PATTERNS.shared);
    await db.session.deleteMany({});
    await db.rateLimit.deleteMany({});
    // Products created by tests (it-/e2e- prefixes) that a crashed run left behind.
    await db.product.deleteMany({
      where: {
        OR: TEST_PRODUCT_PREFIXES.map((p) => ({ slug: { startsWith: p } })),
      },
    });
  } finally {
    await db.$disconnect();
  }
}
