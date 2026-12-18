import { expect, test } from "@playwright/test";
import { eventually, fillCheckout, findRow, fixtures, logIn } from "./fixtures";

/**
 * The brief's 4 "Done when" checks, with the brief's wording as the test names (PLAN.md Phase 6).
 * Each uses fixture data only (e2e- products, e2e+…@example.com users); the stock check uses a
 * coffee that no other test buys, so its numbers are exact even with tests running in parallel.
 */

test("Coffee cannot be added without picking a grind", async ({ page }) => {
  const { users, doneWhen } = fixtures();
  await logIn(page, users.donewhen);

  // UI: Add to cart stays disabled until a grind is picked.
  await page.goto(`/products/${doneWhen.slug}`);
  const add = page.getByTestId("add-to-cart");
  await expect(add).toBeDisabled();
  await expect(page.getByTestId("grind-hint")).toHaveText(
    "Choose a grind to add this coffee to your cart.",
  );
  await page.getByTestId("pack-option-250").click();
  await expect(add).toBeDisabled();

  // API: a request without a grind (bypassing the UI) is rejected with 400 and nothing is added.
  for (const grind of [null, undefined, ""]) {
    const response = await page.request.post("/api/cart/items", {
      data: { variantId: doneWhen.small, grind, quantity: 1 },
    });
    expect(response.status(), `grind ${JSON.stringify(grind)}`).toBe(400);
  }
  const cart = await page.request.get("/api/cart/count");
  expect(await cart.json()).toEqual({ count: 0 });

  // With a grind it works.
  await page.getByTestId("grind-option-FILTER").click();
  await expect(add).toBeEnabled();
});

test("Changing pack size changes the price", async ({ page }) => {
  const { doneWhen } = fixtures();
  await page.goto(`/products/${doneWhen.slug}`);
  const price = page.getByTestId("pack-selector").getByTestId("product-price");
  await expect(price).toHaveText("₹319");
  await page.getByTestId("pack-option-250").click();
  await expect(price).toHaveText("₹699");
  await expect(page.getByTestId("stock-state")).toHaveText(
    "250 g · Only 5 left",
  );
  await page.getByTestId("pack-option-100").click();
  await expect(price).toHaveText("₹319");
});

test("A user places an order and the stock for that pack drops", async ({
  page,
  browser,
}) => {
  const { users, admin, doneWhen } = fixtures();

  // The admin list shows the stock for each pack before the purchase.
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await logIn(adminPage, admin);
  const before = await findRow(adminPage, doneWhen.slug);
  await expect(before.getByTestId("admin-stock-100")).toHaveText("30");
  await expect(before.getByTestId("admin-stock-250")).toHaveText("5");

  // The shopper buys one 250 g pack (whole bean).
  await logIn(page, users.donewhen);
  await page.goto(`/products/${doneWhen.slug}`);
  await page.getByTestId("pack-option-250").click();
  await page.getByTestId("grind-option-WHOLE_BEAN").click();
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByTestId("cart-message")).toContainText(
    "Added 250 g · Whole bean",
  );
  await page.goto("/checkout");
  await fillCheckout(page);
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/orders\/[a-z0-9]+\?placed=1$/, {
    timeout: 15_000,
  });
  await expect(page.getByTestId("order-status")).toHaveText("Paid");

  // Product page: the 250 g pack dropped from 5 to 4; the 100 g pack didn't change.
  await page.goto(`/products/${doneWhen.slug}`);
  await page.getByTestId("pack-option-250").click();
  await expect(page.getByTestId("stock-state")).toHaveText(
    "250 g · Only 4 left",
  );
  await page.getByTestId("pack-option-100").click();
  await expect(page.getByTestId("stock-state")).toHaveText("100 g · In stock");

  // Admin list: 250 g is 4, 100 g is still 30.
  const after = await findRow(adminPage, doneWhen.slug);
  await expect(after.getByTestId("admin-stock-250")).toHaveText("4");
  await expect(after.getByTestId("admin-stock-100")).toHaveText("30");
  await adminContext.close();
});

test("The admin adds a new product and it appears on the store", async ({
  page,
}) => {
  await logIn(page, fixtures().admin);
  const stamp = `${Date.now()}`;
  const name = `E2E New Coffee ${stamp}`;
  const slug = `e2e-new-coffee-${stamp}`;

  await page.goto("/admin/products/new");
  await page.getByTestId("product-name").fill(name);
  await expect(page.getByTestId("product-slug")).toHaveValue(slug);
  await page.getByTestId("product-type-coffee").check();
  await page.getByTestId("product-roast").selectOption("DARK");
  await page.getByTestId("product-origin").fill("India, Chikmagalur");
  await page
    .getByTestId("product-description")
    .fill("A dark roast added by the admin end-to-end test.");
  await page.getByTestId("product-note-chocolatey").check();
  await page.getByTestId("product-note-smoky").check();
  await page.getByTestId("product-brewTempC").fill("93");
  await page.getByTestId("product-brewTimeSec").fill("240");
  await page.getByTestId("product-brewWaterMl").fill("250");
  await page.getByTestId("product-price100").fill("455");
  await page.getByTestId("product-stock100").fill("9");
  await page.getByTestId("product-price250").fill("999.50");
  await page.getByTestId("product-stock250").fill("3");
  await page.getByTestId("product-save").click();

  // Navigation wait only (the 5 s gate is timed by bench:admin from the save's response):
  // the first save on a fresh deployment can meet a cold start of the list page.
  await expect(page).toHaveURL(new RegExp(`/admin/products\\?saved=${slug}$`), {
    timeout: 15_000,
  });
  const savedAt = Date.now();
  await expect(page.getByTestId("admin-saved")).toContainText(name);

  // Admin list: search finds it, with stock per pack.
  const row = await findRow(page, slug);
  await expect(row.getByTestId("admin-stock-100")).toHaveText("9");
  await expect(row.getByTestId("admin-stock-250")).toHaveText("3");

  // Store list (search) and its own page.
  await eventually(page, `/products?q=${stamp}`, async () => {
    await expect(page.getByTestId("product-card")).toHaveCount(1);
    await expect(page.getByTestId("product-name")).toHaveText(name);
  });
  const visibleAfterMs = Date.now() - savedAt;
  test.info().annotations.push({
    type: "visible-after-ms",
    description: String(visibleAfterMs),
  });
  console.log(
    `New product visible on the store ${visibleAfterMs} ms after saving`,
  );

  await page.getByTestId("product-card").click();
  await expect(page).toHaveURL(new RegExp(`/products/${slug}$`));
  await expect(page.getByTestId("product-detail-name")).toHaveText(name);
  await expect(page.getByTestId("product-detail-roast")).toHaveText(
    "Dark roast",
  );
  await expect(
    page.getByTestId("pack-selector").getByTestId("product-price"),
  ).toHaveText("₹455");
  await expect(
    page.getByRole("img", { name: new RegExp(name) }),
  ).toHaveAttribute("src", "/products/_placeholder-coffee-dark.svg");
});
