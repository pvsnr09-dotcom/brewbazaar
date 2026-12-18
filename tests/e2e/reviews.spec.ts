import { expect, test } from "@playwright/test";
import { eventually, fixtures, logIn } from "./fixtures";

/**
 * 7c: logged-in buyers rate a product 1–5 and write a review; the page shows the average and
 * count; at 3+ reviews an AI "Customers say" summary appears, labelled "AI-generated from
 * customer reviews". Global setup gives the `reviewed` tea 3 buyers and 2 reviews (5 and 4 stars).
 */

test("a buyer leaves a review: the average, the count and the AI summary update", async ({
  page,
}) => {
  const { users, reviewed } = fixtures();
  const health = await page.request.get("/api/health");
  const { ai } = (await health.json()) as { ai: "anthropic" | "stub" | "off" };

  await page.goto(`/products/${reviewed.slug}`);
  await expect(page.getByTestId("rating-average")).toHaveText("4.5");
  await expect(page.getByTestId("rating-count")).toHaveText("2 reviews");
  await expect(page.getByTestId("rating-stars")).toHaveAttribute(
    "aria-label",
    "Rated 4.5 out of 5",
  );
  await expect(page.getByTestId("review-summary")).toHaveCount(0);

  await logIn(page, users.reviewer3);
  await page.goto(`/products/${reviewed.slug}`);
  const form = page.getByTestId("review-form");
  await expect(form).toContainText("Write a review");
  await page.getByTestId("review-star-3").click();
  await expect(form.getByRole("radio", { name: "3 stars" })).toBeChecked();
  await page
    .getByTestId("review-body")
    .fill("Pleasant and floral, though it fades quickly. Good value.");
  const started = Date.now();
  await page.getByTestId("review-submit").click();
  await expect(page.getByTestId("review-saved")).toBeVisible();
  // Saving returns without waiting for the model (the summary is made in after()).
  test.info().annotations.push({
    type: "review-save-ms",
    description: String(Date.now() - started),
  });

  await eventually(page, `/products/${reviewed.slug}`, async () => {
    await expect(page.getByTestId("rating-average")).toHaveText("4.0", {
      timeout: 1_000,
    });
    await expect(page.getByTestId("rating-count")).toHaveText("3 reviews");
  });
  await expect(page.getByTestId("review-body-text").first()).toHaveText(
    "Pleasant and floral, though it fades quickly. Good value.",
  );
  await expect(page.getByTestId("review-author").first()).toHaveText("E2E");

  if (ai === "off") {
    // No AI configured on this deployment: nothing is shown rather than a made-up summary.
    test.info().annotations.push({
      type: "ai",
      description: "off: summary not generated (live AI gate PENDING-USER)",
    });
    await expect(page.getByTestId("review-summary")).toHaveCount(0);
    return;
  }

  await eventually(page, `/products/${reviewed.slug}`, async () => {
    await expect(page.getByTestId("review-summary")).toBeVisible({
      timeout: 1_000,
    });
  });
  const summary = page.getByTestId("review-summary");
  await expect(summary.getByRole("heading")).toHaveText("Customers say");
  await expect(page.getByTestId("review-summary-label")).toContainText(
    "AI-generated from customer reviews",
  );
  await expect(page.getByTestId("review-summary-count")).toHaveText(
    "based on 3 reviews",
  );
  const tags = page.getByTestId("review-summary-tag");
  expect(await tags.count()).toBeGreaterThanOrEqual(3);
  expect(await tags.count()).toBeLessThanOrEqual(4);
  for (const tag of await tags.allTextContents())
    expect(tag).toMatch(/^[A-Z][a-z]+: [a-z][a-z -]{1,20}$/);
});

test("only buyers see the review form; others see why", async ({ page }) => {
  const { users, reviewed } = fixtures();
  await page.goto(`/products/${reviewed.slug}`);
  await expect(page.getByTestId("review-login")).toContainText(
    "Only customers who bought it can review",
  );
  await expect(page.getByTestId("review-form")).toHaveCount(0);

  await logIn(page, users.viewer); // bought a different tea
  await page.goto(`/products/${reviewed.slug}`);
  await expect(page.getByTestId("review-not-buyer")).toHaveText(
    "Only customers who bought this can review.",
  );
  await expect(page.getByTestId("review-form")).toHaveCount(0);

  // The API refuses too, not only the page.
  const response = await page.request.post(
    `/api/products/${reviewed.slug}/reviews`,
    { data: { rating: 5, body: "Trying to review without buying it." } },
  );
  expect(response.status()).toBe(403);
});

test("a buyer's own review is prefilled for editing; a too-short review is rejected", async ({
  page,
}) => {
  const { users, reviewed } = fixtures();
  await logIn(page, users.reviewer2);
  await page.goto(`/products/${reviewed.slug}`);
  const form = page.getByTestId("review-form");
  await expect(form).toContainText("Edit your review");
  await expect(page.getByTestId("review-rating-4")).toBeChecked();
  await expect(page.getByTestId("review-body")).toHaveValue(
    "Fruity and smooth. A little light for me, but very pleasant.",
  );

  await page.getByTestId("review-body").fill("Too short");
  await page.getByTestId("review-submit").click();
  await expect(page.getByTestId("review-body-error")).toContainText(
    "at least 10 characters",
  );
  await expect(page.getByTestId("review-body")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
});
