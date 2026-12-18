import { expect, type Page, test } from "@playwright/test";

/**
 * 7d: the user answers 3 questions (strong or light, with milk or black, favourite flavour) and
 * gets 2 BrewBazaar products, each with a brewing tip. One quiz call per run (the API allows 10
 * per hour per IP).
 */

/** Radio inputs are visually hidden; click their visible pill (the parent label). */
const choose = (page: Page, testId: string) =>
  page.getByTestId(testId).locator("xpath=..").click();

test("answering the 3 questions shows 2 product suggestions, each with a brewing tip and a link", async ({
  page,
}) => {
  const health = await page.request.get("/api/health");
  const { ai } = (await health.json()) as { ai: string };

  await page.goto("/");
  await page.getByTestId("nav-taste-match").click();
  await expect(page).toHaveURL(/\/taste-match$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Find your match",
  );
  await expect(
    page.getByRole("group", { name: "1. Do you like it strong or light?" }),
  ).toBeVisible();

  await choose(page, "quiz-strength-strong");
  await choose(page, "quiz-milk-milk");
  await choose(page, "quiz-flavour-malty");
  await expect(page.getByRole("radio", { name: "Malty" })).toBeChecked();
  await page.getByTestId("taste-match-submit").click();

  const results = page.getByTestId("taste-match-results");
  await expect(results).toBeVisible({ timeout: 25_000 });
  await expect(
    page.getByRole("heading", { name: "Your 2 matches" }),
  ).toBeFocused();
  await expect(page.getByTestId("taste-match-source")).toContainText(
    ai === "off"
      ? "Suggested by our flavour matcher"
      : "Suggested by AI from your answers",
  );
  const suggestions = page.getByTestId("taste-match-suggestion");
  await expect(suggestions).toHaveCount(2);
  const slugs = await suggestions.evaluateAll((items) =>
    items.map((item) => item.getAttribute("data-slug")),
  );
  expect(new Set(slugs).size).toBe(2);
  for (const tip of await page.getByTestId("taste-match-tip").allTextContents())
    expect(tip).toMatch(/Brewing tip: .*\d+ ml.*\d+ ?°C/);

  // Each suggestion links to its product page, which is in stock.
  await page.getByTestId("taste-match-link").first().click();
  await expect(page).toHaveURL(new RegExp(`/products/${slugs[0]}$`));
  await expect(page.getByTestId("product-detail-name")).toBeVisible();
  await expect(page.getByTestId("add-to-cart")).toBeEnabled();
});

test("submitting without answers shows what is missing", async ({ page }) => {
  await page.goto("/taste-match");
  await page.getByTestId("taste-match-submit").click();
  await expect(page.getByTestId("taste-match-error")).toHaveText(
    "Answer all three questions.",
  );
  await expect(page.getByTestId("quiz-strength-error")).toBeVisible();
  await expect(page.getByTestId("quiz-milk-error")).toBeVisible();
  await expect(page.getByTestId("quiz-flavour-error")).toBeVisible();
  await expect(page.getByTestId("taste-match-results")).toHaveCount(0);
});
