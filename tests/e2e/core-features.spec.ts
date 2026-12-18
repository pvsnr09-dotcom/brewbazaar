import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { eventually, fillCheckout, findRow, fixtures, logIn } from "./fixtures";

/**
 * The brief's 8 core features, each covered once end to end (PLAN.md Phase 6). This file holds
 * the run's only UI sign-up (sign-up is limited to 10 per IP per hour, and the suite also runs
 * against the live site); every other test logs in as a fixture user.
 */

const LEAK = /passwordHash|password_hash|\$2[aby]\$\d{2}\$/;
const e2eEmail = () =>
  `e2e+${Date.now()}-${randomUUID().slice(0, 6)}@example.com`;
const PASSWORD = `e2e-${randomUUID().slice(0, 12)}`;

/** Collects bodies of auth/account responses on a page, for the passwordHash leak check. */
function watchResponses(page: Page) {
  const bodies: string[] = [];
  page.on("response", async (response) => {
    const url = new URL(response.url());
    if (/^\/(api\/(auth|admin)|account|admin)/.test(url.pathname)) {
      bodies.push(await response.text().catch(() => ""));
    }
  });
  return bodies;
}

async function signUpViaUi(page: Page, email: string) {
  await page.goto("/signup");
  await page.getByTestId("signup-name").fill("E2E Tester");
  await page.getByTestId("signup-email").fill(email);
  await page.getByTestId("signup-password").fill(PASSWORD);
  await page.getByTestId("signup-submit").click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByTestId("account-email")).toHaveText(email);
}

test("Sign up and log in", async ({ page, context }) => {
  const bodies = watchResponses(page);
  const email = e2eEmail();
  await signUpViaUi(page, email);
  await expect(page.getByTestId("account-role")).toHaveText("Customer");

  const [cookie] = (await context.cookies()).filter(
    (c) => c.name === "bb_session",
  );
  expect(cookie).toBeDefined();
  expect(cookie!.httpOnly).toBe(true);
  expect(cookie!.sameSite).toBe("Lax");
  if (page.url().startsWith("https://")) expect(cookie!.secure).toBe(true);

  await page.getByTestId("logout-button").click();
  await expect(page).toHaveURL(/\/$/);
  expect((await context.cookies()).some((c) => c.name === "bb_session")).toBe(
    false,
  );

  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByTestId("account-email")).toHaveText(email);

  expect(bodies.length).toBeGreaterThan(2);
  expect(bodies.filter((b) => LEAK.test(b))).toEqual([]);
});

test("Product list that comes from your database", async ({ page }) => {
  const { teaSlug } = fixtures();
  await page.goto("/products");
  expect(await page.getByTestId("product-card").count()).toBeGreaterThanOrEqual(
    25,
  );
  // A product created in the database by this run's setup is listed: the list is the database.
  await page.goto(
    `/products?q=${encodeURIComponent(teaSlug.split("-").slice(1, 3).join(" "))}`,
  );
  const card = page
    .getByTestId("product-card")
    .filter({ hasText: "E2E Test Tea" });
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId("product-type-badge")).toHaveText("Tea");
  await expect(card.getByTestId("product-origin")).toHaveText(
    "India, E2E Test Estate",
  );
  expect(await card.getByTestId("taste-note").count()).toBeGreaterThanOrEqual(
    2,
  );
});

test("Search or filter", async ({ page }) => {
  await page.goto("/products");
  await page.getByTestId("filter-q").fill("assam");
  await page.getByTestId("filter-type-TEA").check();
  await page.getByTestId("filter-submit").click();
  await expect(page).toHaveURL(/\/products\?(.*&)?q=assam/);
  await expect(page).toHaveURL(/type=TEA/);
  const names = page.getByTestId("product-name");
  await expect(names.first()).toContainText(/assam/i);
  for (const badge of await page.getByTestId("product-type-badge").all())
    await expect(badge).toHaveText("Tea");

  // Filters survive a reload (they live in the URL).
  await page.reload();
  await expect(page.getByTestId("filter-q")).toHaveValue("assam");
  await expect(page.getByTestId("filter-type-TEA")).toBeChecked();
});

test("Product page", async ({ page }) => {
  const { productSlug } = fixtures();
  await page.goto(`/products/${productSlug}`);
  await expect(page.getByTestId("product-detail-name")).toContainText(
    "E2E Test Coffee",
  );
  await expect(page.getByTestId("product-type-badge")).toHaveText("Coffee");
  await expect(page.getByTestId("product-detail-origin")).toHaveText(
    "India, E2E Test Estate",
  );
  await expect(page.getByTestId("product-detail-notes")).toContainText("nutty");
  await expect(page.getByTestId("product-detail-roast")).toHaveText(
    "Medium roast",
  );
  await expect(page.getByTestId("pack-option-100")).toBeVisible();
  await expect(page.getByTestId("pack-option-250")).toBeVisible();
  await expect(page.getByTestId("grind-selector")).toBeVisible();
  await expect(page.getByTestId("brew-water")).toHaveText("250 ml");
  await expect(page.getByTestId("brew-temp")).toHaveText("93 °C");
  await expect(page.getByTestId("brew-time")).toBeVisible();
});

test("Cart, saved in the database for each user", async ({ page, browser }) => {
  const { users, teaSlug } = fixtures();
  await logIn(page, users.corecart);
  await page.goto(`/products/${teaSlug}`);
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByTestId("cart-message")).toContainText("Added 100 g");

  // Log out and back in (a new session): the cart is still there.
  expect((await page.request.post("/api/auth/logout")).status()).toBe(200);
  await page.goto("/cart");
  await expect(page).toHaveURL(/\/login\?next=%2Fcart$/);
  await logIn(page, users.corecart);
  await page.goto("/cart");
  await expect(page.getByTestId("cart-line")).toHaveCount(1);
  await expect(page.getByTestId("line-pack")).toHaveText("100 g");

  // Another user's cart is their own (empty).
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await logIn(otherPage, users.prober);
  await otherPage.goto("/cart");
  await expect(otherPage.getByTestId("cart-empty")).toBeVisible();
  await other.close();
});

test("Checkout with a fake payment (no real money)", async ({ page }) => {
  const { users, teaSlug } = fixtures();
  await logIn(page, users.corebuyer);
  await page.goto(`/products/${teaSlug}`);
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByTestId("cart-message")).toContainText("Added 100 g");

  await page.goto("/checkout");
  await fillCheckout(page, "4000 0000 0000 0002");
  await page.getByTestId("place-order").click();
  await expect(page.getByTestId("checkout-declined")).toContainText("declined");

  await page.getByTestId("checkout-cardNumber").fill("4242 4242 4242 4242");
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/orders\/[a-z0-9]+\?placed=1$/, {
    timeout: 15_000,
  });
  await expect(page.getByTestId("order-status")).toHaveText("Paid");
  await expect(page.getByTestId("order-total")).toHaveText("₹249");
});

test("Order history for the user", async ({ page }) => {
  const { users, viewerOrderId, otherOrderId } = fixtures();
  await logIn(page, users.viewer);
  await page.goto("/orders");
  const row = page
    .getByTestId("order-row")
    .filter({ hasText: viewerOrderId.slice(-8) });
  await expect(row).toHaveCount(1);
  await page.goto(`/orders/${viewerOrderId}`);
  await expect(page.getByTestId("order-status")).toHaveText("Paid");
  await expect(page.getByTestId("order-line-pack")).toContainText("100 g");

  // Another user's order: a real 404, even by typing its id.
  const response = await page.goto(`/orders/${otherOrderId}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByTestId("not-found")).toBeVisible();
});

test("Admin page to add and edit products", async ({ page }) => {
  await logIn(page, fixtures().admin);
  const stamp = `${Date.now()}`;
  const name = `E2E Core Tea ${stamp}`;
  const slug = `e2e-core-tea-${stamp}`;

  await page.goto("/admin/products/new");
  await page.getByTestId("product-name").fill(name);
  await page.getByTestId("product-origin").fill("Nepal, Ilam");
  await page
    .getByTestId("product-description")
    .fill("A tea added and edited by the core-features test.");
  await page.getByTestId("product-note-floral").check();
  await page.getByTestId("product-note-honey").check();
  await page.getByTestId("product-price100").fill("380");
  await page.getByTestId("product-stock100").fill("4");
  await page.getByTestId("product-price250").fill("850");
  await page.getByTestId("product-stock250").fill("4");
  await page.getByTestId("product-save").click();
  await expect(page).toHaveURL(new RegExp(`saved=${slug}$`), {
    timeout: 15_000,
  });

  const row = await findRow(page, slug);
  await row.getByTestId("admin-edit").click();
  await page.getByTestId("product-price100").fill("395");
  await page.getByTestId("product-save").click();
  await expect(page).toHaveURL(new RegExp(`saved=${slug}$`), {
    timeout: 15_000,
  });

  await eventually(page, `/products/${slug}`, async () => {
    await expect(
      page.getByTestId("pack-selector").getByTestId("product-price"),
    ).toHaveText("₹395");
  });
});
