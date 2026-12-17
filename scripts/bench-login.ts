/**
 * Login latency benchmark (PLAN.md Phase 2 gate: login p95 < 500 ms).
 *
 * Usage: npm run bench:login -- <base-url> [--p95 500] [--requests 50] [--concurrency 5]
 *
 * 1. Creates a throwaway USER bench+<timestamp>@example.com directly in the database the target
 *    uses (bcryptjs, cost 10, exactly like a sign-up). This is a login benchmark, so it doesn't go
 *    through the rate-limited sign-up endpoint.
 * 2. Benchmarks POST /api/auth/login with that user: every request is a SUCCESSFUL login, and only
 *    failed logins count towards the rate limits, so no limit is disabled or weakened.
 * 3. Deletes the user (its sessions cascade).
 * Database: localhost → DATABASE_URL_TEST (run the server on the test DB), anything else →
 * DATABASE_URL. Credentials are never printed.
 */
import { randomUUID } from "node:crypto";
import { parseBenchArgs } from "./lib/bench-args";
import { describeRun, runLatency } from "./lib/bench-core";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}

async function main() {
  const args = process.argv.slice(2);
  const base = args.shift()?.replace(/\/+$/, "");
  if (!base)
    throw new Error("Usage: npm run bench:login -- <base-url> [--p95 500]");
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base);
  if (isLocal) {
    const testUrl = process.env.DATABASE_URL_TEST;
    if (!testUrl)
      throw new Error(
        "DATABASE_URL_TEST is not set (local runs use the test DB).",
      );
    process.env.DATABASE_URL = testUrl;
    process.env.DIRECT_URL = testUrl;
  }

  const email = `bench+${Date.now()}-${randomUUID().slice(0, 6)}@example.com`;
  const password = `bench-${randomUUID()}`;
  const options = parseBenchArgs([
    `${base}/api/auth/login`,
    "--method",
    "POST",
    "--body",
    JSON.stringify({ email, password }),
    ...args,
  ]);

  const { db } = await import("../src/lib/db");
  const { hashPassword } = await import("../src/server/auth/password");
  await db.user.create({
    data: { email, passwordHash: await hashPassword(password), role: "USER" },
  });

  try {
    console.log(
      `${describeRun(options)} (dedicated bench+… user, successful logins)`,
    );
    const { rows, failed } = await runLatency(options);
    console.table(rows);
    if (failed) {
      console.error("FAIL: p95 is over the threshold or a request failed.");
      process.exitCode = 1;
    }
  } finally {
    const { count } = await db.user.deleteMany({ where: { email } });
    console.log(
      `Cleanup: removed ${count} benchmark user (its sessions cascade).`,
    );
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
