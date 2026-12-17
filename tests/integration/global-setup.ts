import { prepareTestDatabase } from "../support/test-db";

/** Runs once before all integration tests (DATABASE_URL already points at the test DB). */
export default async function setup() {
  await prepareTestDatabase();
}
