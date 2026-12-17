import { prepareTestDatabase } from "../support/test-db";

/** Local runs only: migrate, seed and reset brewbazaar_test before the tests start. */
export default async function globalSetup() {
  await prepareTestDatabase();
}
