import { expect, test } from "@playwright/test";
import { fixtures, logIn } from "./fixtures";

/**
 * 7e: "Subscribe monthly" on a product page → the subscribe page (pack, grind, address, test
 * card) → the first order is placed and the subscription is listed on /account, where it can be
 * cancelled. Logged out, /account and /subscribe go to the login page.
 */

test("subscribing places the first order and lists the subscription on /account; cancel removes it", async ({
  page,
}) => {
  const { users, subscribable } = fixtures();
  await logIn(page, users.subscriber);

  await page.goto(`/products/${subscribable.slug}`);
  await page.getByTestId("subscribe-link").click();
  await expect(page).toHaveURL(new RegExp(`/subscribe/${subscribable.slug}$`));
  await expect(page.getByTestId("subscribe-heading")).toContainText(
    subscribable.name,
  );

  await page.getByTestId("subscribe-pack-250").click();
  await page.getByTestId("subscribe-quantity").selectOption("2");
  await expect(page.getByTestId("subscribe-total")).toHaveText(
    "₹1,598 a month",
  );
  await page.getByTestId("subscribe-fullName").fill("E2E Subscriber");
  await page.getByTestId("subscribe-phone").fill("+91 98765 43210");
  await page.getByTestId("subscribe-line1").fill("12 MG Road");
  await page.getByTestId("subscribe-city").fill("Bengaluru");
  await page.getByTestId("subscribe-state").selectOption("Karnataka");
  await page.getByTestId("subscribe-pincode").fill("560001");
  await page.getByTestId("subscribe-cardNumber").fill("4242 4242 4242 4242");
  await page.getByTestId("subscribe-expiry").fill("12/30");
  await page.getByTestId("subscribe-cvc").fill("123");

  // Coffee without a grind is refused by the server, like the cart.
  await page.getByTestId("subscribe-submit").click();
  await expect(page.getByTestId("subscribe-grind-error")).toHaveText(
    "Choose a grind for this coffee.",
  );

  await page.getByTestId("subscribe-grind").selectOption("FILTER");
  await page.getByTestId("subscribe-submit").click();
  await expect(page).toHaveURL(/\/account\?subscribed=1$/);

  const sub = page.getByTestId("subscription");
  await expect(sub).toHaveCount(1);
  await expect(sub.getByTestId("subscription-product")).toHaveText(
    subscribable.name,
  );
  await expect(sub).toContainText("250 g · Filter × 2");
  await expect(sub.getByTestId("subscription-last-result")).toHaveText(
    "Last run: Order placed",
  );

  // The first order is in the order history.
  await page.goto("/orders");
  await expect(
    page.getByTestId("order-row").first().getByTestId("order-total"),
  ).toHaveText("₹1,598");

  await page.goto("/account");
  await page.getByTestId("subscription-cancel").click();
  await expect(page.getByTestId("subscriptions-empty")).toBeVisible();
  await expect(page.getByTestId("subscription")).toHaveCount(0);
});

test("logged out, /account and /subscribe go to the login page", async ({
  page,
}) => {
  const { subscribable } = fixtures();
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
  await expect(page.getByTestId("login-form")).toBeVisible();

  await page.goto(`/subscribe/${subscribable.slug}`);
  await expect(page).toHaveURL(
    new RegExp(
      `/login\\?next=${encodeURIComponent(`/subscribe/${subscribable.slug}`)}$`,
    ),
  );

  const api = await page.request.post("/api/subscriptions", { data: {} });
  expect(api.status()).toBe(401);
});
