/**
 * Proves the database-level rules from the CHECK-constraint migrations (products, packs, cart and
 * order lines, orders, sessions, rate limits) and the unique indexes.
 * Runs ONLY against DATABASE_URL_TEST, and refuses any database not named "brewbazaar_test".
 * Every row it creates uses the "constraint-check-" prefix and is deleted at the end.
 *
 * Usage: npx tsx scripts/check-db-constraints.ts
 */
import type { Db } from "../src/lib/db";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}

const url = process.env.DATABASE_URL_TEST;
if (!url) {
  console.error("DATABASE_URL_TEST is not set.");
  process.exit(1);
}

// Point the shared client (src/lib/db.ts) at the test database before it is created.
// main() also checks the connected database name before touching anything.
process.env.DATABASE_URL = url;
process.env.DIRECT_URL = url; // keep any Prisma CLI call on the test DB too
let db!: Db; // assigned from the dynamic import at the bottom, before main() runs
const PREFIX = "constraint-check-";

type Outcome = {
  check: string;
  expected: "reject" | "accept";
  pass: boolean;
  detail: string;
};
const outcomes: Outcome[] = [];

function firstLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const line = message
    .split("\n")
    .find((l) => /constraint|violat|Unique/i.test(l));
  return (line ?? message.split("\n")[0] ?? "").trim().slice(0, 140);
}

async function expectReject(
  check: string,
  expectedSignal: string,
  action: () => Promise<unknown>,
) {
  try {
    await action();
    outcomes.push({
      check,
      expected: "reject",
      pass: false,
      detail: "was ACCEPTED",
    });
  } catch (error) {
    const text = `${error instanceof Error ? error.message : String(error)} ${
      (error as { code?: string }).code ?? ""
    }`;
    const pass = text.includes(expectedSignal);
    outcomes.push({
      check,
      expected: "reject",
      pass,
      detail: pass
        ? `rejected (${expectedSignal})`
        : `rejected for another reason: ${firstLine(error)}`,
    });
  }
}

async function expectAccept(check: string, action: () => Promise<unknown>) {
  try {
    await action();
    outcomes.push({
      check,
      expected: "accept",
      pass: true,
      detail: "accepted",
    });
  } catch (error) {
    outcomes.push({
      check,
      expected: "accept",
      pass: false,
      detail: `REJECTED: ${firstLine(error)}`,
    });
  }
}

const brew = { brewWaterMl: 200, brewTempC: 90, brewTimeSec: 180 };
const base = (suffix: string) => ({
  slug: `${PREFIX}${suffix}`,
  name: `Constraint check ${suffix}`,
  origin: "Test",
  description: "Temporary row created by scripts/check-db-constraints.ts.",
  tasteNotes: ["malty", "nutty"],
  imageUrl: "/products/none.svg",
  ...brew,
});

async function cleanUp() {
  await db.order.deleteMany({
    where: { user: { email: { startsWith: PREFIX } } },
  }); // user FK is RESTRICT
  await db.rateLimit.deleteMany({ where: { key: { startsWith: PREFIX } } });
  await db.user.deleteMany({ where: { email: { startsWith: PREFIX } } }); // cascades cart + lines + sessions
  await db.product.deleteMany({ where: { slug: { startsWith: PREFIX } } }); // cascades variants
}

async function main() {
  const [{ current_database: dbName }] = await db.$queryRaw<
    { current_database: string }[]
  >`SELECT current_database()`;
  if (dbName !== "brewbazaar_test") {
    throw new Error(
      `Refusing to run: connected to "${dbName}", expected "brewbazaar_test".`,
    );
  }
  console.log(`Connected to ${dbName}\n`);
  await cleanUp(); // leftovers from an interrupted run

  // Controls: valid rows must be accepted.
  await expectAccept("valid tea (no roast) with 100 g + 250 g", () =>
    db.product.create({
      data: {
        ...base("tea"),
        type: "TEA",
        variants: {
          create: [
            {
              sizeGrams: 100,
              pricePaise: 29900,
              minPricePaise: 14950,
              stock: 10,
            },
            {
              sizeGrams: 250,
              pricePaise: 64900,
              minPricePaise: 32450,
              stock: 10,
            },
          ],
        },
      },
    }),
  );
  await expectAccept("valid coffee (roast MEDIUM) with 100 g", () =>
    db.product.create({
      data: {
        ...base("coffee"),
        type: "COFFEE",
        roastLevel: "MEDIUM",
        variants: {
          create: [
            {
              sizeGrams: 100,
              pricePaise: 39900,
              minPricePaise: 19950,
              stock: 10,
            },
          ],
        },
      },
    }),
  );
  const bare = await db.product.create({
    data: { ...base("bare-tea"), type: "TEA" },
  });

  // product: roast level must match type.
  await expectReject(
    "tea WITH a roast level",
    "product_roast_level_matches_type_check",
    () =>
      db.product.create({
        data: { ...base("tea-roast"), type: "TEA", roastLevel: "LIGHT" },
      }),
  );
  await expectReject(
    "coffee WITHOUT a roast level",
    "product_roast_level_matches_type_check",
    () =>
      db.product.create({
        data: { ...base("coffee-no-roast"), type: "COFFEE" },
      }),
  );

  // product_variant: stock, size, price.
  await expectReject(
    "variant with stock -1",
    "product_variant_stock_non_negative_check",
    () =>
      db.productVariant.create({
        data: {
          productId: bare.id,
          sizeGrams: 100,
          pricePaise: 19900,
          minPricePaise: 9950,
          stock: -1,
        },
      }),
  );
  await expectReject(
    "variant with size 200 g",
    "product_variant_size_grams_allowed_check",
    () =>
      db.productVariant.create({
        data: {
          productId: bare.id,
          sizeGrams: 200,
          pricePaise: 19900,
          minPricePaise: 9950,
          stock: 5,
        },
      }),
  );
  await expectReject(
    "variant with price 0",
    "product_variant_price_paise_positive_check",
    () =>
      db.productVariant.create({
        data: {
          productId: bare.id,
          sizeGrams: 250,
          pricePaise: 0,
          minPricePaise: 0,
          stock: 5,
        },
      }),
  );

  // cart_item: one line per (cart, variant, grind), NULL grind included.
  const user = await db.user.create({
    data: {
      email: `${PREFIX}user@example.test`,
      passwordHash: "not-a-real-hash",
      cart: { create: {} },
    },
    include: { cart: true },
  });
  const cartId = user.cart!.id;
  const teaVariant = await db.productVariant.findFirstOrThrow({
    where: { product: { slug: `${PREFIX}tea` }, sizeGrams: 100 },
  });
  const coffeeVariant = await db.productVariant.findFirstOrThrow({
    where: { product: { slug: `${PREFIX}coffee` }, sizeGrams: 100 },
  });

  await expectAccept("first cart line for a tea variant (grind NULL)", () =>
    db.cartItem.create({
      data: { cartId, variantId: teaVariant.id, quantity: 1 },
    }),
  );
  await expectReject(
    "second cart line, same tea variant (grind NULL)",
    "P2002",
    () =>
      db.cartItem.create({
        data: { cartId, variantId: teaVariant.id, quantity: 2 },
      }),
  );
  await expectAccept(
    "coffee lines with different grinds (FILTER, ESPRESSO)",
    async () => {
      await db.cartItem.create({
        data: {
          cartId,
          variantId: coffeeVariant.id,
          grind: "FILTER",
          quantity: 1,
        },
      });
      await db.cartItem.create({
        data: {
          cartId,
          variantId: coffeeVariant.id,
          grind: "ESPRESSO",
          quantity: 1,
        },
      });
    },
  );
  await expectReject("duplicate coffee line (same grind FILTER)", "P2002", () =>
    db.cartItem.create({
      data: {
        cartId,
        variantId: coffeeVariant.id,
        grind: "FILTER",
        quantity: 1,
      },
    }),
  );
  await expectReject(
    "cart line updated to quantity 0",
    "cart_item_quantity_positive_check",
    () =>
      db.cartItem.updateMany({
        where: { cartId, variantId: teaVariant.id },
        data: { quantity: 0 },
      }),
  );

  // Orders (Phase 4). An order and its lines are created atomically, so a rejected line leaves
  // nothing behind.
  const order = (
    suffix: string,
    fields: Partial<{
      totalPaise: number;
      phone: string;
      pincode: string;
    }> = {},
    line: Partial<{
      sizeGrams: number;
      unitPricePaise: number;
      quantity: number;
    }> = {},
  ) =>
    db.order.create({
      data: {
        userId: user.id,
        status: "PAID",
        totalPaise: 29900,
        fullName: "Constraint Check",
        phone: "9999999999",
        line1: "1 Test Street",
        city: "Bengaluru",
        state: "Karnataka",
        pincode: "560001",
        idempotencyKey: `${PREFIX}order-${suffix}`,
        ...fields,
        items: {
          create: [
            {
              variantId: teaVariant.id,
              productName: "Constraint check tea",
              sizeGrams: 100,
              unitPricePaise: 29900,
              quantity: 1,
              ...line,
            },
          ],
        },
      },
    });
  await expectAccept("valid order with one line", () => order("ok"));
  await expectReject(
    "second order with the same idempotency key",
    "P2002",
    () => order("ok"),
  );
  await expectReject(
    "order line with quantity 0",
    "order_item_quantity_positive_check",
    () => order("qty", {}, { quantity: 0 }),
  );
  await expectReject(
    "order line with unit price 0",
    "order_item_unit_price_paise_positive_check",
    () => order("price", {}, { unitPricePaise: 0 }),
  );
  await expectReject(
    "order line with a 200 g pack",
    "order_item_size_grams_allowed_check",
    () => order("size", {}, { sizeGrams: 200 }),
  );
  await expectReject(
    "order with total 0",
    "order_total_paise_positive_check",
    () => order("total", { totalPaise: 0 }),
  );
  await expectReject(
    "order with phone '+919999999999' (not normalised)",
    "order_phone_format_check",
    () => order("phone", { phone: "+919999999999" }),
  );
  await expectReject(
    "order with pincode '012345'",
    "order_pincode_format_check",
    () => order("pincode", { pincode: "012345" }),
  );

  // session (Phase 2): expiry after creation; rows die with their user.
  const now = new Date();
  await expectAccept("valid session (expires in 7 days)", () =>
    db.session.create({
      data: {
        id: `${PREFIX}session-ok`,
        userId: user.id,
        expiresAt: new Date(now.getTime() + 7 * 24 * 3600 * 1000),
      },
    }),
  );
  await expectReject(
    "session that expires before it was created",
    "session_expires_after_created_check",
    () =>
      db.session.create({
        data: {
          id: `${PREFIX}session-bad`,
          userId: user.id,
          createdAt: now,
          expiresAt: new Date(now.getTime() - 1000),
        },
      }),
  );
  await expectReject("session for a user that doesn't exist", "P2003", () =>
    db.session.create({
      data: {
        id: `${PREFIX}session-orphan`,
        userId: `${PREFIX}no-such-user`,
        expiresAt: new Date(now.getTime() + 1000),
      },
    }),
  );

  // rate_limit (Phase 2): a counter is at least 1; keys are unique.
  await expectAccept("valid rate-limit counter", () =>
    db.rateLimit.create({
      data: {
        key: `${PREFIX}rl`,
        count: 1,
        resetAt: new Date(now.getTime() + 60_000),
      },
    }),
  );
  await expectReject(
    "rate-limit counter of 0",
    "rate_limit_count_positive_check",
    () =>
      db.rateLimit.create({
        data: {
          key: `${PREFIX}rl-zero`,
          count: 0,
          resetAt: new Date(now.getTime() + 60_000),
        },
      }),
  );
  await expectReject("duplicate rate-limit key", "P2002", () =>
    db.rateLimit.create({
      data: {
        key: `${PREFIX}rl`,
        count: 1,
        resetAt: new Date(now.getTime() + 60_000),
      },
    }),
  );
}

import("../src/lib/db")
  .then((module) => {
    db = module.db;
    return main();
  })
  .catch((error) => {
    console.error(`Script error: ${firstLine(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await cleanUp();
      const left =
        (await db.product.count({ where: { slug: { startsWith: PREFIX } } })) +
        (await db.user.count({ where: { email: { startsWith: PREFIX } } })) +
        (await db.session.count({ where: { id: { startsWith: PREFIX } } })) +
        (await db.rateLimit.count({ where: { key: { startsWith: PREFIX } } }));
      console.table(outcomes);
      console.log(
        `Cleanup: ${left === 0 ? "all test rows deleted" : `${left} rows LEFT BEHIND`}`,
      );
      if (left !== 0 || outcomes.some((o) => !o.pass)) process.exitCode = 1;
    } finally {
      await db.$disconnect();
    }
  });
