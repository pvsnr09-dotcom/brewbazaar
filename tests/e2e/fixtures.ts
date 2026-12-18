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

/** The admin list row for one product (searched by slug, so exactly one row). */
export async function findRow(page: Page, slug: string) {
  await page.goto(`/admin/products?q=${encodeURIComponent(slug)}`);
  const row = page.getByTestId("admin-product-row");
  await expect(row).toHaveCount(1);
  return row;
}

/** Reloads a store page until `check` passes (other server instances catch up within 4 s). */
export async function eventually(
  page: Page,
  url: string,
  check: () => Promise<void>,
) {
  await expect(async () => {
    await page.goto(url);
    await check();
  }).toPass({ timeout: 15_000, intervals: [250, 500, 1000] });
}

/** Fills the checkout address and card fields. */
export async function fillCheckout(page: Page, card = "4242 4242 4242 4242") {
  await page.getByTestId("checkout-fullName").fill("E2E Shopper");
  await page.getByTestId("checkout-phone").fill("+91 98765 43210");
  await page.getByTestId("checkout-line1").fill("12 MG Road");
  await page.getByTestId("checkout-city").fill("Bengaluru");
  await page.getByTestId("checkout-state").selectOption("Karnataka");
  await page.getByTestId("checkout-pincode").fill("560001");
  await page.getByTestId("checkout-cardNumber").fill(card);
  await page.getByTestId("checkout-expiry").fill("12/30");
  await page.getByTestId("checkout-cvc").fill("123");
}
