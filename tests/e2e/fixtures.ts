import { expect, type Page } from "@playwright/test";
import {
  type E2eFixtures,
  type E2eUser,
  FIXTURES_ENV,
} from "../support/e2e-fixtures";

/** Users and the test product created by global-setup.ts for this run. */
export function fixtures(): E2eFixtures {
  const raw = process.env[FIXTURES_ENV];
  if (!raw)
    throw new Error("E2E fixtures missing: global-setup.ts didn't run.");
  return JSON.parse(raw) as E2eFixtures;
}

/** Logs a page's browser context in through the API (no sign-up, so no sign-up rate limit). */
export async function logIn(page: Page, user: E2eUser) {
  const response = await page.request.post("/api/auth/login", {
    data: { email: user.email, password: user.password },
  });
  expect(response.status(), "fixture login").toBe(200);
}
