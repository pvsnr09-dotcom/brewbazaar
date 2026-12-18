import { expect, test, type Page } from "@playwright/test";
import { products as seedProducts } from "../../prisma/seed-data/products";

const cards = (page: Page) => page.getByTestId("product-card");

async function openCatalogue(page: Page) {
  await page.goto("/products");
  await expect(cards(page).first()).toBeVisible();
}

test.describe("catalogue", () => {
  test("the home page link to /products works", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Browse the shop" }).click();
    await expect(page).toHaveURL(/\/products$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Teas & coffees" }),
    ).toBeVisible();
    await expect(cards(page).first()).toBeVisible();
  });

  test("/products shows at least 25 product cards (30 with seed data)", async ({
    page,
  }) => {
    await openCatalogue(page);
    const count = await cards(page).count();
    expect(count).toBeGreaterThanOrEqual(25);
    // Every seeded product is listed. (During an E2E run the clearly named e2e- test product is
    // listed too, so the total can be 31.)
    const slugs = await cards(page).evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-product-slug")),
    );
    for (const seed of seedProducts)
      expect(slugs, seed.slug).toContain(seed.slug);
    await expect(page.getByTestId("product-count")).toHaveText(
      `${count} teas and coffees`,
    );
  });

  test("every card shows a name, an origin, at least 2 taste notes and a ₹ price", async ({
    page,
  }) => {
    await openCatalogue(page);
    for (const card of await cards(page).all()) {
      await expect(card.getByTestId("product-name")).toHaveText(/\S/);
      await expect(card.getByTestId("product-origin")).toHaveText(/\S/);
      expect(
        await card.getByTestId("taste-note").count(),
      ).toBeGreaterThanOrEqual(2);
      await expect(card.getByTestId("product-price")).toHaveText(/₹\s?[\d,]+/);
    }
  });

  test("shows at least one Tea badge and one Coffee badge", async ({
    page,
  }) => {
    await openCatalogue(page);
    const badges = page.getByTestId("product-type-badge");
    expect(await badges.filter({ hasText: /^Tea$/ }).count()).toBeGreaterThan(
      0,
    );
    expect(
      await badges.filter({ hasText: /^Coffee$/ }).count(),
    ).toBeGreaterThan(0);
  });

  test("coffee cards show a roast level and tea cards don't", async ({
    page,
  }) => {
    await openCatalogue(page);
    const coffees = await page
      .locator('[data-testid="product-card"][data-product-type="COFFEE"]')
      .all();
    const teas = await page
      .locator('[data-testid="product-card"][data-product-type="TEA"]')
      .all();
    expect(coffees.length).toBeGreaterThan(0);
    expect(teas.length).toBeGreaterThan(0);
    for (const card of coffees) {
      await expect(card.getByTestId("product-roast")).toHaveText(
        /^(Light|Medium|Medium-dark|Dark) roast$/,
      );
    }
    for (const card of teas) {
      await expect(card.getByTestId("product-roast")).toHaveCount(0);
    }
  });

  test("clicking a card opens /products/<slug> with the same product name", async ({
    page,
  }) => {
    await openCatalogue(page);
    const card = cards(page).filter({ hasText: "Monsooned Malabar" });
    const slug = await card.getAttribute("data-product-slug");
    const name = await card.getByTestId("product-name").textContent();
    expect(slug).toBe("monsooned-malabar");

    await card.click();
    await expect(page).toHaveURL(new RegExp(`/products/${slug}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      name ?? "",
    );
    await expect(page).toHaveTitle(`${name} | BrewBazaar`);
  });

  test("an unknown product shows the not-found page with status 404", async ({
    page,
  }) => {
    const response = await page.goto("/products/does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(page.getByTestId("not-found")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Browse all teas & coffees" }),
    ).toHaveAttribute("href", "/products");
  });

  test("GET /api/health returns 200 with db ok", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const body = await response.json();
    expect(body).toMatchObject({ status: "ok", db: "ok" });
    expect(Number.isNaN(Date.parse(body.time))).toBe(false);
  });

  test("/products logs no console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));

    await openCatalogue(page);
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });
});
