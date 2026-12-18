import { countE2eLeftovers, deleteE2eData } from "../support/e2e-fixtures";
import { assertTestDatabase } from "../support/test-db";

/**
 * Removes everything the E2E suite created (only e2e+…@example.com users and their reviews,
 * subscriptions, orders and sessions, and e2e- products with their summaries), then prints what is left, which
 * should all be 0.
 */
export default async function globalTeardown() {
  const { db } = await import("../../src/lib/db");
  try {
    if (!process.env.PLAYWRIGHT_BASE_URL) await assertTestDatabase(db);
    const removed = await deleteE2eData(db);
    const left = await countE2eLeftovers(db);
    console.log(
      `E2E teardown: removed ${removed.reviews} review(s), ${removed.summaries} summary(ies), ` +
        `${removed.subscriptions} subscription(s), ${removed.priceAlerts} price alert(s), ${removed.tickets} ticket(s), ${removed.coupons} coupon(s), ` +
        `${removed.orders} order(s), ${removed.users} user(s), ${removed.products} product(s). ` +
        `Left: ${Object.entries(left)
          .map(([name, count]) => `${name} ${count}`)
          .join(", ")}.`,
    );
  } finally {
    await db.$disconnect();
  }
}
