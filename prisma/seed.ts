/**
 * Seeds the catalogue and the admin user. Safe to re-run, including on production.
 *
 * Default mode, create-only (`npx prisma db seed`):
 * - Missing products (by slug) and missing variants (by productId + sizeGrams) are created,
 *   with their initial stock.
 * - Existing products and variants are left completely unchanged: no text, price, stock or
 *   isActive updates. Admin edits and real orders are never undone.
 *
 * Sync mode (`npx prisma db seed -- --sync`, or SEED_SYNC=1):
 * - Also updates the text fields and prices of existing seeded products from the seed file.
 * - Still never touches stock or isActive.
 *
 * Both modes: the admin user is created if missing (by lower-cased email); an existing user
 * only gets role ADMIN, never a new password. Nothing is ever deleted.
 */
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { originCountries } from "../src/lib/origin";
import { defaultMinPricePaise } from "../src/lib/price-rules";
import { products, type SeedProduct } from "./seed-data/products";

const CONCURRENCY = 5;
const SYNC = process.argv.includes("--sync") || process.env.SEED_SYNC === "1";

type Tally = {
  productsCreated: number;
  productsUpdated: number;
  variantsCreated: number;
  pricesUpdated: number;
};

async function seedProduct({ variants, ...fields }: SeedProduct, tally: Tally) {
  const existing = await db.product.findUnique({
    where: { slug: fields.slug },
    select: { id: true, variants: { select: { id: true, sizeGrams: true } } },
  });

  if (!existing) {
    await db.product.create({
      data: {
        ...fields,
        originCountries: originCountries(fields.origin),
        variants: { create: variants.map(withFloor) },
      },
    });
    tally.productsCreated += 1;
    tally.variantsCreated += variants.length;
    return;
  }

  if (SYNC) {
    // `fields` has no stock or isActive, so neither can change here.
    await db.product.update({
      where: { id: existing.id },
      data: { ...fields, originCountries: originCountries(fields.origin) },
    });
    tally.productsUpdated += 1;
  }

  for (const variant of variants) {
    const current = existing.variants.find(
      (v) => v.sizeGrams === variant.sizeGrams,
    );
    if (!current) {
      await db.productVariant.create({
        data: { productId: existing.id, ...withFloor(variant) },
      });
      tally.variantsCreated += 1;
    } else if (SYNC) {
      await db.productVariant.update({
        where: { id: current.id },
        // never stock; the floor moves with the price so min <= price always holds
        data: {
          pricePaise: variant.pricePaise,
          minPricePaise: defaultMinPricePaise(variant.pricePaise),
        },
      });
      tally.pricesUpdated += 1;
    }
  }
}

function withFloor<T extends { pricePaise: number }>(
  variant: T,
): T & { minPricePaise: number } {
  return {
    ...variant,
    minPricePaise: defaultMinPricePaise(variant.pricePaise),
  };
}

async function seedProducts(): Promise<Tally> {
  const tally: Tally = {
    productsCreated: 0,
    productsUpdated: 0,
    variantsCreated: 0,
    pricesUpdated: 0,
  };
  for (let i = 0; i < products.length; i += CONCURRENCY) {
    await Promise.all(
      products.slice(i, i + CONCURRENCY).map((p) => seedProduct(p, tally)),
    );
  }
  return tally;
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

/** Starter coupons, created once by code (never changed afterwards, even in sync mode). */
async function seedCoupons(): Promise<number> {
  const coupons = [
    {
      code: "WELCOME10",
      description: "10% off your order",
      type: "PERCENT",
      value: 10,
      minOrderPaise: 0,
    },
    {
      code: "SAVE100",
      description: "₹100 off orders of ₹999 or more",
      type: "FLAT",
      value: 10000,
      minOrderPaise: 99900,
    },
    {
      code: "TEA15",
      description: "15% off orders of ₹499 or more",
      type: "PERCENT",
      value: 15,
      minOrderPaise: 49900,
    },
  ] as const;
  let created = 0;
  for (const coupon of coupons) {
    const existing = await db.coupon.findUnique({
      where: { code: coupon.code },
    });
    if (existing) continue;
    await db.coupon.create({ data: coupon });
    created += 1;
  }
  return created;
}

async function main() {
  console.log(
    SYNC
      ? "Mode: sync (updates text fields and prices of existing products; never stock or isActive)"
      : "Mode: create-only (existing products and variants are left unchanged)",
  );
  const started = performance.now();
  const tally = await seedProducts();
  const adminEnsured = await seedAdmin();
  console.log(`Coupons: ${await seedCoupons()} created.`);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(
    `Products: ${tally.productsCreated} created, ${tally.productsUpdated} updated. ` +
      `Variants: ${tally.variantsCreated} created, ${tally.pricesUpdated} prices updated. (${seconds} s)`,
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
