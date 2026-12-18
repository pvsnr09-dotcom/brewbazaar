import { expect, test } from "@playwright/test";
import { eventually, findRow, fixtures, logIn } from "./fixtures";

/**
 * Phase 5: admin. Uses the e2e ADMIN fixture and e2e- products only. A product created here gets
 * an "e2e-…" slug (its name starts "E2E"), so the teardown deletes it.
 */

const ADMIN_PAGES = (editId: string) => [
  "/admin",
  "/admin/products",
  "/admin/products/new",
  `/admin/products/${editId}/edit`,
  "/admin/orders",
];

// "The admin adds a new product and it appears on the store" is in done-when.spec.ts.

test("the admin form shows errors and saves nothing when input is invalid", async ({
  page,
}) => {
  await logIn(page, fixtures().admin);
  await page.goto("/admin/products/new");
  await page.getByTestId("product-name").fill(`E2E Invalid ${Date.now()}`);
  await page.getByTestId("product-type-coffee").check();
  await page.getByTestId("product-note-floral").check();
  await page.getByTestId("product-price100").fill("400");
  await page.getByTestId("product-price250").fill("1200");
  await page.getByTestId("product-save").click();

  await expect(page.getByTestId("product-form-error")).toBeVisible();
  await expect(page.getByTestId("product-roastLevel-error")).toHaveText(
    "Coffee needs a roast level",
  );
  await expect(page.getByTestId("product-tasteNotes-error")).toHaveText(
    "Pick at least 2 taste notes",
  );
  await expect(page.getByTestId("product-price250-error")).toContainText(
    "less than 2.5×",
  );
  await expect(page.getByTestId("product-origin-error")).toBeVisible();
  await expect(page.getByTestId("product-roast")).toBeFocused();
  await expect(page).toHaveURL(/\/admin\/products\/new$/);
});

test("the admin edits a price and the store shows it", async ({ page }) => {
  const { admin, adminEdit } = fixtures();
  await logIn(page, admin);

  const row = await findRow(page, adminEdit.slug);
  await row.getByTestId("admin-edit").click();
  await expect(page).toHaveURL(`/admin/products/${adminEdit.id}/edit`);
  await expect(page.getByTestId("product-slug-fixed")).toContainText(
    `/products/${adminEdit.slug}`,
  );
  await expect(page.getByTestId("product-slug")).toHaveCount(0);
  await expect(page.getByTestId("product-price100")).toHaveValue("259");
  await page.getByTestId("product-price100").fill("312.50");
  await page.getByTestId("product-stock100").fill("3");
  await page.getByTestId("product-save").click();
  await expect(page).toHaveURL(/\/admin\/products\?saved=/, {
    timeout: 15_000,
  });

  const updated = await findRow(page, adminEdit.slug);
  await expect(updated.getByTestId("admin-pack-100")).toContainText("₹312.50");
  await expect(updated.getByTestId("admin-stock-100")).toHaveText("3");

  // The product page reads price and stock fresh on every request.
  await page.goto(`/products/${adminEdit.slug}`);
  await expect(page.getByTestId("product-price")).toHaveText("₹312.50");
  await expect(page.getByTestId("stock-state")).toHaveText(
    "100 g · Only 3 left",
  );
});

test("hiding a product removes it from the store and its page 404s", async ({
  page,
}) => {
  const { admin, adminHide } = fixtures();
  await logIn(page, admin);

  const row = await findRow(page, adminHide.slug);
  await expect(row.getByTestId("admin-active")).toHaveText("Visible");
  await row.getByRole("button", { name: /^Hide / }).click();
  await expect(row.getByTestId("admin-active")).toHaveText("Hidden");

  await expect(async () => {
    const response = await page.goto(`/products/${adminHide.slug}`);
    expect(response?.status()).toBe(404);
    await expect(page.getByTestId("not-found")).toBeVisible();
  }).toPass({ timeout: 15_000, intervals: [500, 1000] });

  const query = adminHide.slug.replace(/-/g, " ");
  await eventually(
    page,
    `/products?q=${encodeURIComponent(query)}`,
    async () => {
      await expect(page.getByTestId("product-card")).toHaveCount(0);
    },
  );

  // Still in the admin list, and it can be shown again.
  const hidden = await findRow(page, adminHide.slug);
  await hidden.getByRole("button", { name: /^Show / }).click();
  await expect(hidden.getByTestId("admin-active")).toHaveText("Visible");
});

test("the orders list shows a test order with its customer and items", async ({
  page,
}) => {
  const { admin, otherOrderId, users } = fixtures();
  await logIn(page, admin);
  await page.goto("/admin/orders?status=PAID");
  const order = page
    .getByTestId("admin-order")
    .filter({ hasText: otherOrderId });
  await expect(order).toHaveCount(1);
  await expect(order.getByTestId("admin-order-email")).toHaveText(
    users.other.email,
  );
  await expect(order.getByTestId("order-status")).toHaveText("Paid");
  await expect(order.getByTestId("admin-order-total")).toHaveText("₹249");
  await expect(order.getByTestId("admin-order-item")).toContainText(
    "1 × E2E Test Tea",
  );
});

test("a USER can't reach any admin page or action", async ({ page }) => {
  const { users, adminEdit } = fixtures();
  await logIn(page, users.prober);

  for (const path of ADMIN_PAGES(adminEdit.id)) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByTestId("not-found")).toBeVisible();
    await expect(page.getByTestId("product-form")).toHaveCount(0);
    await expect(page.getByTestId("admin-products")).toHaveCount(0);
  }

  const api = page.request;
  const results = await Promise.all([
    api.get("/api/admin/products"),
    api.post("/api/admin/products", { data: { name: "E2E hack" } }),
    api.get(`/api/admin/products/${adminEdit.id}`),
    api.patch(`/api/admin/products/${adminEdit.id}`, { data: { name: "x" } }),
    api.post(`/api/admin/products/${adminEdit.id}/visibility`, {
      data: { active: false },
    }),
    api.get("/api/admin/orders"),
  ]);
  expect(results.map((r) => r.status())).toEqual([
    403, 403, 403, 403, 403, 403,
  ]);

  // Nothing changed: the product is still visible with its price.
  await page.goto(`/products/${adminEdit.slug}`);
  await expect(page.getByTestId("product-detail-name")).toBeVisible();
});

test("a logged-out visitor to an admin page goes to the login page", async ({
  page,
}) => {
  for (const path of [
    "/admin/products",
    "/admin/orders",
    "/admin/products/new",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(
      new RegExp(`/login\\?next=${encodeURIComponent(path)}$`),
    );
  }
});
