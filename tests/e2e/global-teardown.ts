import { countE2eLeftovers, deleteE2eData } from "../support/e2e-fixtures";
import { assertTestDatabase } from "../support/test-db";

/**
 * Removes everything the E2E suite created (only e2e+…@example.com users, their orders and
 * sessions, and e2e- products), then prints what is left, which should all be 0.
 */
export default async function globalTeardown() {
  const { db } = await import("../../src/lib/db");
  try {
    if (!process.env.PLAYWRIGHT_BASE_URL) await assertTestDatabase(db);
    const removed = await deleteE2eData(db);
    const left = await countE2eLeftovers(db);
    console.log(
      `E2E teardown: removed ${removed.users} user(s), ${removed.orders} order(s), ${removed.products} product(s). ` +
        `Left: e2e users ${left.e2eUsers}, e2e products ${left.e2eProducts}, e2e orders ${left.e2eOrders}, e2e sessions ${left.e2eSessions}.`,
    );
  } finally {
    await db.$disconnect();
  }
}
