import { expect, test } from "@playwright/test";
import { fillCheckout, fixtures, logIn } from "./fixtures";

/** Phases 9 and 10: post-submission extras. Each test uses its own fixture user and product. */

test("9.1 a buyer sees the wrong-price block and no order is placed", async ({
  page,
}) => {
  const f = fixtures();
  await logIn(page, f.users.blocked);
  await page.goto("/checkout");
  await fillCheckout(page);
  await page.getByTestId("place-order").click();
  await expect(
    page.getByText(
      "This item can't be bought right now. We've alerted the team.",
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/checkout/);
  await page.goto("/orders");
  await expect(page.getByTestId("order-row")).toHaveCount(0);
});

test("9.2 the video loads only after the play button is pressed", async ({
  page,
}) => {
  const f = fixtures();
  await page.goto(`/products/${f.video.slug}`);
  const section = page.getByTestId("brew-video");
  await expect(
    section.getByRole("heading", { name: "Watch how it's brewed" }),
  ).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(
    page.locator('script[src*="youtube"], iframe[src*="youtube"]'),
  ).toHaveCount(0);

  const play = section.getByRole("button", { name: /Play video/ });
  await play.focus();
  await page.keyboard.press("Enter");
  const iframe = page.getByTestId("product-video-iframe");
  await expect(iframe).toHaveAttribute(
    "src",
    `https://www.youtube-nocookie.com/embed/${f.video.videoId}?autoplay=1&rel=0`,
  );
  await expect(iframe).toHaveAttribute("title", /How to brew/);
});

test("9.2 a product without a video has no video section", async ({ page }) => {
  const f = fixtures();
  await page.goto(`/products/${f.noVideo.slug}`);
  await expect(page.getByTestId("brew-guide")).toBeVisible();
  await expect(page.getByTestId("brew-video")).toHaveCount(0);
});

test("10.1 a pack near expiry shows the badge, the struck-through price and the month", async ({
  page,
}) => {
  const f = fixtures();
  await page.goto(`/products/${f.markdown.slug}`);
  await expect(page.getByTestId("best-before-badge")).toContainText(
    /Best before soon · 25% off · best before \w+ \d{4}/,
  );
  await expect(page.getByTestId("product-price")).toContainText("₹224.25");
  await expect(page.getByTestId("product-list-price")).toContainText("₹299");
});
