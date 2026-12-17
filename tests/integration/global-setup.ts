import { execSync } from "node:child_process";
import { Prisma } from "@prisma/client";
import { products } from "../../prisma/seed-data/products";
import { assertTestDatabase } from "./db-guard";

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

/**
 * Runs once before all integration tests (DATABASE_URL already points at the test DB):
 * 1. refuse unless connected to brewbazaar_test,
 * 2. apply migrations, 3. seed in sync mode so text and prices match the seed file,
 * 4. reset the state the seed never touches (isActive, stock) so every run starts the same.
 */
export default async function setup() {
  // `migrate deploy` connects through DIRECT_URL, which the guard query below can't see,
  // so require it to be the very same (test) URL before running any migration.
  if (
    !process.env.DATABASE_URL ||
    process.env.DIRECT_URL !== process.env.DATABASE_URL
  ) {
    throw new Error(
      "Refusing to run integration tests: DIRECT_URL must equal DATABASE_URL (the test database).",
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
  } finally {
    await db.$disconnect();
  }
}
