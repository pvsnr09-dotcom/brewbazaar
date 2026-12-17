/**
 * Seeds the catalogue and the admin user. Safe to re-run, including on production:
 * - Products are upserted by slug (`isActive` is never touched, so hidden products stay hidden).
 * - Variants are upserted by (productId, sizeGrams). On an existing variant only the price is
 *   updated; stock is set only when the variant is created, so re-seeding never undoes orders.
 * - The admin user is upserted by lower-cased email; an existing user only gets role ADMIN,
 *   never a new password.
 * - Nothing is ever deleted.
 *
 * Run with `npx prisma db seed` (uses DATABASE_URL).
 */
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { products, type SeedProduct } from "./seed-data/products";

const CONCURRENCY = 5;

async function upsertProduct({ variants, ...fields }: SeedProduct) {
  const product = await db.product.upsert({
    where: { slug: fields.slug },
    create: fields,
    update: fields,
  });
  await Promise.all(
    variants.map((variant) =>
      db.productVariant.upsert({
        where: {
          productId_sizeGrams: {
            productId: product.id,
            sizeGrams: variant.sizeGrams,
          },
        },
        create: { productId: product.id, ...variant },
        update: { pricePaise: variant.pricePaise }, // never stock
      }),
    ),
  );
}

async function seedProducts() {
  for (let i = 0; i < products.length; i += CONCURRENCY) {
    await Promise.all(products.slice(i, i + CONCURRENCY).map(upsertProduct));
  }
}

/** Returns whether an admin user for ADMIN_EMAIL now exists. Never logs the email or password. */
async function seedAdmin(): Promise<boolean> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn(
      "WARNING: ADMIN_EMAIL or ADMIN_PASSWORD is not set; skipping the admin user.",
    );
    return false;
  }
  const existing = await db.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    await db.user.update({ where: { email }, data: { role: "ADMIN" } });
  } else {
    const passwordHash = await bcrypt.hash(password, 10);
    await db.user.create({ data: { email, passwordHash, role: "ADMIN" } });
  }
  return true;
}

async function printSummary(adminEnsured: boolean) {
  const [total, byType, byRoast, variantCount, outOfStock] = await Promise.all([
    db.product.count(),
    db.product.groupBy({
      by: ["type"],
      _count: { _all: true },
      orderBy: { type: "asc" },
    }),
    db.product.groupBy({
      by: ["roastLevel"],
      where: { type: "COFFEE" },
      _count: { _all: true },
      orderBy: { roastLevel: "asc" },
    }),
    db.productVariant.count(),
    db.productVariant.count({ where: { stock: 0 } }),
  ]);
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminExists =
    adminEnsured && email
      ? (await db.user.count({ where: { email, role: "ADMIN" } })) === 1
      : false;

  console.log("Seed summary");
  console.log(`  products:            ${total}`);
  console.log(
    `  by type:             ${byType.map((t) => `${t.type} ${t._count._all}`).join(", ")}`,
  );
  console.log(
    `  coffee roast levels: ${byRoast.map((r) => `${r.roastLevel} ${r._count._all}`).join(", ")}`,
  );
  console.log(`  variants:            ${variantCount}`);
  console.log(`  out-of-stock:        ${outOfStock}`);
  console.log(`  admin user exists:   ${adminExists ? "yes" : "no"}`);
}

async function main() {
  const started = performance.now();
  await seedProducts();
  const adminEnsured = await seedAdmin();
  console.log(
    `Upserted ${products.length} products in ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
  await printSummary(adminEnsured);
}

main()
  .catch((error: unknown) => {
    console.error(
      "Seed failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
