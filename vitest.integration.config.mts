import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Integration tests against the TEST database only (`npm run test:integration`). Not run in CI.
try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}

const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) {
  throw new Error(
    "DATABASE_URL_TEST is not set; integration tests need the test database.",
  );
}
// Everything in this run (global setup, Prisma CLI calls and test workers) uses the test database.
// DIRECT_URL too: Prisma Migrate connects through directUrl, so leaving it at the main database's
// value would make `migrate deploy` in the global setup migrate the wrong database.
process.env.DATABASE_URL = testUrl;
process.env.DIRECT_URL = testUrl;

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["tests/integration/global-setup.ts"],
    setupFiles: ["tests/integration/setup.ts"],
    // AI calls use the deterministic stub: no network, no key needed, no cost.
    env: { DATABASE_URL: testUrl, DIRECT_URL: testUrl, AI_PROVIDER: "stub" },
    // One file at a time: the tests share one database.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
