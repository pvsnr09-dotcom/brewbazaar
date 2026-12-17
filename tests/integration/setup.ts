import { beforeAll } from "vitest";
import { db } from "@/lib/db";
import { assertTestDatabase } from "./db-guard";

// Runs in every test worker before its tests: never let a test touch a non-test database.
beforeAll(async () => {
  await assertTestDatabase(db);
});
