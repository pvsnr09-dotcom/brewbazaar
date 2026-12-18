import { randomUUID } from "node:crypto";
import type { Db } from "../../src/lib/db";
import { originCountries } from "../../src/lib/origin";
import { hashPassword } from "../../src/server/auth/password";

/**
 * Test data the E2E suite needs, created directly in the database the target site uses (the test
 * DB locally, production for live runs) and deleted afterwards. Everything is clearly marked:
 * users are e2e+…@example.com, products have the slug prefix "e2e-".
 */
export const E2E_EMAIL = /^e2e\+[a-z0-9-]+@example\.com$/;
export const E2E_PRODUCT_PREFIX = "e2e-";

export type E2eUser = { email: string; password: string };
export type E2eFixtures = {
  users: Record<"shopper" | "auth" | "other" | "extra", E2eUser>;
  productSlug: string;
};

export const FIXTURES_ENV = "E2E_FIXTURES";

/** USERs for the tests (one per area so parallel tests never share a cart) and a test coffee. */
export async function createE2eFixtures(db: Db): Promise<E2eFixtures> {
  const stamp = `${Date.now()}-${randomUUID().slice(0, 6)}`;
  const roles = ["shopper", "auth", "other", "extra"] as const;
  const users = {} as E2eFixtures["users"];
  for (const role of roles) {
    const email = `e2e+${stamp}-${role}@example.com`;
    const password = `e2e-${randomUUID()}`;
    await db.user.create({
      data: { email, passwordHash: await hashPassword(password), role: "USER" },
    });
    users[role] = { email, password };
  }

  const productSlug = `${E2E_PRODUCT_PREFIX}${stamp}-coffee`;
  const origin = "India, E2E Test Estate";
  await db.product.create({
    data: {
      slug: productSlug,
      name: `E2E Test Coffee ${stamp}`,
      type: "COFFEE",
      origin,
      originCountries: originCountries(origin),
      description:
        "Automated-test product, created and deleted by the E2E suite. Not for sale.",
      tasteNotes: ["nutty", "caramel"],
      roastLevel: "MEDIUM",
      imageUrl: "/products/chikmagalur.svg",
      brewWaterMl: 250,
      brewTempC: 93,
      brewTimeSec: 240,
      variants: {
        create: [
          { sizeGrams: 100, pricePaise: 29900, stock: 50 },
          { sizeGrams: 250, pricePaise: 64900, stock: 50 },
        ],
      },
    },
  });
  return { users, productSlug };
}

/** Counts of everything the E2E suite may leave behind (all should be 0 after teardown). */
export async function countE2eLeftovers(db: Db) {
  const users = (
    await db.user.findMany({
      where: { email: { endsWith: "@example.com" } },
      select: { id: true, email: true },
    })
  ).filter((u) => E2E_EMAIL.test(u.email));
  const ids = users.map((u) => u.id);
  const [products, orders, sessions] = await Promise.all([
    db.product.count({ where: { slug: { startsWith: E2E_PRODUCT_PREFIX } } }),
    db.order.count({ where: { userId: { in: ids } } }),
    db.session.count({ where: { userId: { in: ids } } }),
  ]);
  return {
    e2eUsers: users.length,
    e2eProducts: products,
    e2eOrders: orders,
    e2eSessions: sessions,
  };
}

/**
 * Deletes e2e data in a safe order: the e2e users' orders first (Order → User is RESTRICT), then
 * the users (carts and sessions cascade), then e2e- products (packs cascade; order lines that
 * referenced them keep their snapshot and get variantId = NULL).
 */
export async function deleteE2eData(db: Db) {
  const users = (
    await db.user.findMany({
      where: { email: { endsWith: "@example.com" } },
      select: { id: true, email: true },
    })
  ).filter((u) => E2E_EMAIL.test(u.email));
  const ids = users.map((u) => u.id);
  const orders = await db.order.deleteMany({ where: { userId: { in: ids } } });
  const removedUsers = await db.user.deleteMany({ where: { id: { in: ids } } });
  const products = await db.product.deleteMany({
    where: { slug: { startsWith: E2E_PRODUCT_PREFIX } },
  });
  return {
    orders: orders.count,
    users: removedUsers.count,
    products: products.count,
  };
}
