import { defineConfig, devices } from "@playwright/test";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}

const externalBaseURL = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalBaseURL ?? "http://localhost:3000";

// Local runs build and start the app against the TEST database, because the auth tests write
// (sign-ups, sessions). Against a deployed site, the tests only create e2e+…@example.com accounts,
// which tests/e2e/global-teardown.ts deletes afterwards.
if (!externalBaseURL) {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl)
    throw new Error(
      "DATABASE_URL_TEST is not set; local E2E runs use the test database.",
    );
  process.env.DATABASE_URL = testUrl;
  process.env.DIRECT_URL = testUrl;
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  // Against the live site: fewer parallel browsers and a longer wait per expectation, so a
  // burst of 80 tests doesn't queue on cold serverless instances. Latency gates are measured
  // separately by the bench:* scripts; this only paces the functional tests.
  workers: externalBaseURL ? 4 : undefined,
  expect: { timeout: externalBaseURL ? 10_000 : 5_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  // Local: prepares the test DB. Every run: creates the e2e fixtures (users, test product).
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Start a production build locally only when no external URL is given.
  webServer: externalBaseURL
    ? undefined
    : {
        command: "npm run build && npm run start",
        url: baseURL,
        // Never reuse a server that might be connected to the main database.
        reuseExistingServer: false,
        timeout: 240_000,
        env: {
          DATABASE_URL: process.env.DATABASE_URL ?? "",
          DIRECT_URL: process.env.DIRECT_URL ?? "",
          // The local server uses the AI stub; live runs use whatever production is set to.
          AI_PROVIDER: "stub",
        },
      },
});
