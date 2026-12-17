import {
  TEST_EMAIL_PATTERNS,
  assertTestDatabase,
  deleteTestUsers,
} from "../support/test-db";

/**
 * Removes the accounts the E2E tests created (sessions cascade). Only emails matching
 * e2e+…@example.com / bench+…@example.com are ever deleted, so real accounts can't be touched.
 * Local runs: the test database. Runs against a deployed site: the database in DATABASE_URL.
 */
export default async function globalTeardown() {
  const { db } = await import("../../src/lib/db");
  try {
    if (!process.env.PLAYWRIGHT_BASE_URL) await assertTestDatabase(db);
    const removed = await deleteTestUsers(db, TEST_EMAIL_PATTERNS.shared);
    console.log(`E2E teardown: removed ${removed} test account(s).`);
  } finally {
    await db.$disconnect();
  }
}
