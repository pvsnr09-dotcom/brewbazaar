import { expect, test } from "@playwright/test";

/** Relies on the seed data (identical locally on the test DB and in production). */
test.describe("catalogue filters and product page", () => {
  test("filtering by type shows only that type", async ({ page }) => {
    await page.goto("/products");
    await page.getByTestId("filter-type-COFFEE").check();
    await page.getByTestId("filter-submit").click();
    await expect(page).toHaveURL(/type=COFFEE/);
    const shown = await page.getByTestId("product-card").count();
    expect(shown).toBeGreaterThanOrEqual(15); // 15 seeded coffees (+ the e2e test coffee)
    await expect(page.getByTestId("product-count")).toHaveText(
      `${shown} results`,
    );
    const types = await page
      .locator('[data-testid="product-card"]')
      .evaluateAll((cards) =>
        cards.map((c) => c.getAttribute("data-product-type")),
      );
    expect(new Set(types)).toEqual(new Set(["COFFEE"]));
  });

  test("origin and taste filters narrow the results, and a reload keeps them", async ({
    page,
  }) => {
    await page.goto("/products");
    await page.getByTestId("filter-origin-India").check();
    await page.getByTestId("filter-taste-spicy").check();
    await page.getByTestId("filter-submit").click();
    await expect(page).toHaveURL(/origin=India/);
    await expect(page).toHaveURL(/taste=spicy/);
    const count = await page.getByTestId("product-count").textContent();

    for (const card of await page.getByTestId("product-card").all()) {
      await expect(card.getByTestId("product-origin")).toHaveText(/^India/);
      await expect(
        card.getByTestId("taste-note").filter({ hasText: /^spicy$/ }),
      ).toHaveCount(1);
    }

    await page.reload();
    await expect(page.getByTestId("product-count")).toHaveText(count ?? "");
    await expect(page.getByTestId("filter-origin-India")).toBeChecked();
    await expect(page.getByTestId("filter-taste-spicy")).toBeChecked();
    await expect(page.getByTestId("filter-chip")).toHaveCount(2);
  });

  test("a filter with no matches shows an empty state with a clear link", async ({
    page,
  }) => {
    await page.goto("/products?q=zzzz-no-such-tea");
    await expect(page.getByTestId("empty-state")).toBeVisible();
    await page.getByTestId("clear-filters").click();
    await expect(page).toHaveURL(/\/products$/);
    await expect(page.getByTestId("product-card").first()).toBeVisible();
  });

  test("bad filter values are ignored (no error)", async ({ page }) => {
    const response = await page.goto(
      "/products?type=JUICE&taste=umami&page=-4&roast=BURNT",
    );
    expect(response?.status()).toBe(200);
    await expect(page.getByTestId("product-count")).toHaveText(
      /teas and coffees/,
    );
  });

  test("Changing pack size changes the price", async ({ page }) => {
    await page.goto("/products/darjeeling-first-flush");
    const price = page.getByTestId("product-price");
    await expect(price).toHaveText("₹649");
    await page.getByTestId("pack-option-250").click();
    await expect(price).toHaveText("₹1,449");
    await expect(page.getByTestId("stock-state")).toContainText("250 g");
    await page.getByTestId("pack-option-100").click();
    await expect(price).toHaveText("₹649");
  });

  test("Coffee cannot be added without picking a grind", async ({ page }) => {
    await page.goto("/products/chikmagalur");
    const add = page.getByTestId("add-to-cart");
    await expect(page.getByTestId("grind-selector")).toBeVisible();
    await expect(page.locator('input[name="grind"]:checked')).toHaveCount(0); // no default
    await expect(add).toBeDisabled();
    await expect(page.getByTestId("grind-hint")).toBeVisible();
    await page.getByTestId("grind-option-ESPRESSO").click();
    await expect(add).toBeEnabled();
    await expect(page.getByTestId("grind-hint")).toHaveCount(0);
  });

  test("tea has no grind selector and can be added straight away", async ({
    page,
  }) => {
    await page.goto("/products/assam-ctc");
    await expect(page.getByTestId("grind-selector")).toHaveCount(0);
    await expect(page.getByTestId("add-to-cart")).toBeEnabled();
  });

  test("the brewing guide shows water amount, temperature and steeping time", async ({
    page,
  }) => {
    await page.goto("/products/assam-ctc");
    const guide = page.getByTestId("brew-guide");
    await expect(guide).toBeVisible();
    await expect(guide.getByTestId("brew-water")).toHaveText("200 ml");
    await expect(guide.getByTestId("brew-temp")).toHaveText("100 °C");
    await expect(guide.getByTestId("brew-time")).toHaveText("4 min");
  });

  test("an out-of-stock pack is disabled and the in-stock pack is preselected", async ({
    page,
  }) => {
    await page.goto("/products/white-peony"); // 250 g is out of stock in the seed
    await expect(
      page.getByTestId("pack-option-250").locator("input"),
    ).toBeDisabled();
    await expect(page.getByTestId("pack-option-250")).toContainText(
      "Out of stock",
    );
    await expect(
      page.getByTestId("pack-option-100").locator("input"),
    ).toBeChecked();

    await page.goto("/products/kenya-aa"); // 100 g is out of stock
    await expect(
      page.getByTestId("pack-option-100").locator("input"),
    ).toBeDisabled();
    await expect(
      page.getByTestId("pack-option-250").locator("input"),
    ).toBeChecked();
  });
});
