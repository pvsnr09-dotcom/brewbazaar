import {
  FIXTURES_ENV,
  createE2eFixtures,
  deleteE2eData,
} from "../support/e2e-fixtures";
import { assertTestDatabase, prepareTestDatabase } from "../support/test-db";

/**
 * Local runs: migrate, seed and reset brewbazaar_test. All runs: remove leftovers from an
 * interrupted earlier run, then create this run's e2e users and test product in the database the
 * target site uses, and hand their details to the tests through an environment variable.
 */
export default async function globalSetup() {
  const live = Boolean(process.env.PLAYWRIGHT_BASE_URL);
  if (!live) await prepareTestDatabase();

  const { db } = await import("../../src/lib/db");
  try {
    if (!live) await assertTestDatabase(db);
    await deleteE2eData(db);
    const fixtures = await createE2eFixtures(db);
    process.env[FIXTURES_ENV] = JSON.stringify(fixtures);
  } finally {
    await db.$disconnect();
  }
}
