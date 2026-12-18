import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { fixtures, logIn } from "./fixtures";

/**
 * Phase 4: cart, checkout (mock card) and order history. Every test uses its own fixture user,
 * so tests can run in parallel, and the fixture products (e2e- prefix), so no real stock is used.
 */

const APPROVED = "4242 4242 4242 4242";
const DECLINED = "4000 0000 0000 0002";

async function fillCheckout(page: Page, card: string) {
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

async function addTea(page: Page) {
  await page.goto(`/products/${fixtures().teaSlug}`);
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByTestId("cart-message")).toContainText("Added 100 g");
}

function orderIdFrom(url: string): string {
  const match = /\/orders\/([a-z0-9]+)/.exec(url);
  if (!match?.[1]) throw new Error(`No order id in ${url}`);
  return match[1];
}

test("checkout with the test card: cart to order history, 250 g stock drops", async ({
  page,
}) => {
  const { users, productSlug } = fixtures();
  await logIn(page, users.shopper);

  await page.goto(`/products/${productSlug}`);
  await page.getByTestId("pack-option-250").click();
  await expect(page.getByTestId("stock-state")).toHaveText(
    "250 g · Only 4 left",
  );
  await page.getByTestId("grind-option-ESPRESSO").click();
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByTestId("cart-message")).toContainText(
    "Added 250 g · Espresso",
  );
  await expect(page.getByTestId("cart-count")).toHaveText("1");

  await page.getByTestId("view-cart").click();
  await expect(page).toHaveURL(/\/cart$/);
  const line = page.getByTestId("cart-line");
  await expect(line).toHaveCount(1);
  await expect(line.getByTestId("line-pack")).toHaveText("250 g · Espresso");
  await expect(line.getByTestId("line-unit-price")).toHaveText("₹649 each");
  await expect(page.getByTestId("cart-subtotal")).toHaveText("₹649");

  await page.getByTestId("checkout-link").click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByTestId("checkout-total")).toHaveText("₹649");
  await fillCheckout(page, APPROVED);
  await page.getByTestId("place-order").click();

  await expect(page).toHaveURL(/\/orders\/[a-z0-9]+\?placed=1$/);
  await expect(page.getByTestId("order-confirmation")).toBeVisible();
  const orderId = orderIdFrom(page.url());
  await expect(page.getByTestId("order-number")).toHaveText(
    `Order #${orderId}`,
  );
  await expect(page.getByTestId("order-status")).toHaveText("Paid");
  await expect(page.getByTestId("order-line-pack")).toContainText(
    "250 g · Espresso",
  );
  await expect(page.getByTestId("cart-count")).toHaveCount(0);

  await page.goto("/orders");
  const row = page.getByTestId("order-row").filter({ hasText: orderId });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId("order-status")).toHaveText("Paid");
  await expect(row.getByTestId("order-total")).toHaveText("₹649");

  // The 250 g pack dropped by one; the 100 g pack didn't change.
  await page.goto(`/products/${productSlug}`);
  await expect(page.getByTestId("pack-option-100")).toContainText("In stock");
  await page.getByTestId("pack-option-250").click();
  await expect(page.getByTestId("stock-state")).toHaveText(
    "250 g · Only 3 left",
  );
});

test("a declined card shows a decline message and leaves the cart as it was", async ({
  page,
}) => {
  const { users } = fixtures();
  await logIn(page, users.decliner);
  await addTea(page);

  await page.goto("/checkout");
  // Not a test card: a field error, and no order.
  await fillCheckout(page, "4111 1111 1111 1111");
  await page.getByTestId("place-order").click();
  await expect(page.getByTestId("cardNumber-error")).toContainText(
    "Use a test card",
  );

  await page.getByTestId("checkout-cardNumber").fill(DECLINED);
  await page.getByTestId("place-order").click();
  await expect(page.getByTestId("checkout-declined")).toContainText("declined");
  await expect(page).toHaveURL(/\/checkout$/);

  await page.goto("/cart");
  await expect(page.getByTestId("cart-line")).toHaveCount(1);
  await page.goto("/orders");
  await expect(page.getByTestId("order-row")).toHaveCount(1);
  await expect(page.getByTestId("order-status")).toHaveText("Payment declined");
});

test("Checkout with an empty cart is blocked", async ({ page }) => {
  const { users } = fixtures();
  await logIn(page, users.extra);

  const response = await page.goto("/checkout");
  expect(response?.status()).toBe(200); // after the redirect
  await expect(page).toHaveURL(/\/cart\?notice=empty-cart$/);
  await expect(page.getByTestId("cart-notice")).toBeVisible();
  await expect(page.getByTestId("cart-empty")).toBeVisible();

  const api = await page.request.post("/api/checkout", {
    data: {
      fullName: "E2E",
      phone: "9876543210",
      line1: "1 Test Street",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      cardNumber: APPROVED,
      expiry: "12/30",
      cvc: "123",
      idempotencyKey: randomUUID(),
    },
  });
  expect(api.status()).toBe(400);
  expect((await api.json()).error).toBe("empty_cart");
});

test("Coffee cannot be added without picking a grind (server: 400)", async ({
  page,
}) => {
  const { users, productSlug, teaSlug } = fixtures();
  await logIn(page, users.prober);

  await page.goto(`/products/${productSlug}`);
  const coffeePack = await page
    .getByTestId("pack-option-100")
    .locator("input")
    .getAttribute("value");
  const coffee = await page.request.post("/api/cart/items", {
    data: { variantId: coffeePack },
  });
  expect(coffee.status()).toBe(400);
  expect((await coffee.json()).error).toBe("grind_required");

  await page.goto(`/products/${teaSlug}`);
  const teaPack = await page
    .getByTestId("pack-option-100")
    .locator("input")
    .getAttribute("value");
  const tea = await page.request.post("/api/cart/items", {
    data: { variantId: teaPack, grind: "FILTER" },
  });
  expect(tea.status()).toBe(400);
  expect((await tea.json()).error).toBe("grind_not_allowed");

  await page.goto("/cart");
  await expect(page.getByTestId("cart-empty")).toBeVisible();
});

test("logged out, Add to cart goes to login and back to the product with the choice kept", async ({
  page,
}) => {
  const { users, productSlug } = fixtures();
  await page.goto(`/products/${productSlug}`);
  await page.getByTestId("pack-option-100").click();
  await page.getByTestId("grind-option-FILTER").click();
  await page.getByTestId("add-to-cart").click();

  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByTestId("login-email").fill(users.returner.email);
  await page.getByTestId("login-password").fill(users.returner.password);
  await page.getByTestId("login-submit").click();

  await expect(page).toHaveURL(
    new RegExp(`/products/${productSlug}\\?size=100&grind=FILTER$`),
  );
  await expect(
    page.getByTestId("grind-option-FILTER").locator("input"),
  ).toBeChecked();
  await expect(
    page.getByTestId("pack-option-100").locator("input"),
  ).toBeChecked();
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByTestId("cart-message")).toContainText(
    "Added 100 g · Filter",
  );
});

test("the cart survives logging out and back in", async ({ page }) => {
  const { users } = fixtures();
  await logIn(page, users.keeper);
  await addTea(page);

  expect((await page.request.post("/api/auth/logout")).status()).toBe(200);
  await page.goto("/cart");
  await expect(page).toHaveURL(/\/login\?next=%2Fcart$/);

  await logIn(page, users.keeper);
  await page.goto("/cart");
  await expect(page.getByTestId("cart-line")).toHaveCount(1);
  await expect(page.getByTestId("cart-count")).toHaveText("1");
});

test("another user's order URL is a 404, and so is a made-up one", async ({
  page,
}) => {
  const { users, otherOrderId } = fixtures();
  await logIn(page, users.prober);

  const theirs = await page.goto(`/orders/${otherOrderId}`);
  expect(theirs?.status()).toBe(404);
  await expect(page.getByTestId("not-found")).toBeVisible();
  await expect(page.getByText("E2E Other")).toHaveCount(0);

  const madeUp = await page.goto("/orders/cmdoesnotexist00000000000");
  expect(madeUp?.status()).toBe(404);

  expect((await page.request.get(`/api/orders/${otherOrderId}`)).status()).toBe(
    404,
  );

  // The owner can open it.
  await logIn(page, users.other);
  const own = await page.goto(`/orders/${otherOrderId}`);
  expect(own?.status()).toBe(200);
  await expect(page.getByTestId("order-number")).toHaveText(
    `Order #${otherOrderId}`,
  );
});

test("a double click on Place order creates exactly one order", async ({
  page,
}) => {
  const { users } = fixtures();
  await logIn(page, users.doubler);
  await addTea(page);
  await page.goto("/checkout");
  await fillCheckout(page, APPROVED);
  await page.getByTestId("place-order").dblclick();

  await expect(page).toHaveURL(/\/orders\/[a-z0-9]+\?placed=1$/);
  await page.goto("/orders");
  await expect(page.getByTestId("order-row")).toHaveCount(1);
});
