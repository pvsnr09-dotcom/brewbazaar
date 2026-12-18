import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { fillCheckout, fixtures, logIn } from "./fixtures";

test("coupon: admin adds it, it shows on /offers, a buyer applies it and the order has the discount", async ({
  browser,
}) => {
  const f = fixtures();
  const code = `E2E${randomUUID()
    .slice(0, 6)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "Q")}`;

  const adminPage = await (await browser.newContext()).newPage();
  await logIn(adminPage, f.admin);
  await adminPage.goto("/admin/coupons");
  const form = adminPage.getByTestId("coupon-add-form");
  await form.getByTestId("coupon-form-code").fill(code);
  await form.getByTestId("coupon-form-description").fill("E2E 20% off");
  await form.getByTestId("coupon-form-type").selectOption("PERCENT");
  await form.getByTestId("coupon-form-value").fill("20");
  await form.getByTestId("coupon-add").click();
  await expect(adminPage.getByTestId("coupon-msg")).toContainText(
    `Saved ${code}`,
  );

  const page = await (await browser.newContext()).newPage();
  await page.goto("/offers");
  await expect(
    page.getByTestId("offer-code").filter({ hasText: code }),
  ).toBeVisible();

  await logIn(page, f.users.couponer);
  await page.goto("/cart");
  await page.getByTestId("coupon-input").fill(code.toLowerCase());
  await page.getByTestId("coupon-apply").click();
  await expect(page.getByTestId("cart-discount")).toHaveText("−₹119.60"); // 20% of ₹598
  await expect(page.getByTestId("cart-total")).toHaveText("₹478.40");

  await page.goto("/checkout");
  await fillCheckout(page);
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/orders\/[a-z0-9]+/);
  await expect(page.getByTestId("order-discount")).toHaveText("−₹119.60");
  await expect(page.getByTestId("order-total")).toHaveText("₹478.40");
});

test("chat: suggests a real tea, then opens a ticket the admin sees", async ({
  browser,
}) => {
  const f = fixtures();
  const page = await (await browser.newContext()).newPage();
  await logIn(page, f.users.chatter);
  await page.goto("/");
  await page.getByTestId("chat-open").click();
  const input = page.getByTestId("chat-input");
  await input.fill("suggest a fruity tea");
  await input.press("Enter");
  const link = page.getByTestId("chat-product").first();
  await expect(link).toHaveAttribute("href", /^\/products\/[a-z0-9-]+$/);

  const issue = `My package is damaged ${randomUUID().slice(0, 6)}`;
  await input.fill("my package is damaged");
  await input.press("Enter");
  await expect(page.getByTestId("chat-bot").last()).toContainText("describe");
  await input.fill(issue);
  await input.press("Enter");
  await expect(page.getByTestId("chat-bot").last()).toContainText(
    "Shall I create it?",
  );
  await input.fill("yes");
  await input.press("Enter");
  await expect(page.getByTestId("chat-bot").last()).toContainText(
    /ticket #\d+ is open/,
  );

  const adminPage = await (await browser.newContext()).newPage();
  await logIn(adminPage, f.admin);
  await adminPage.goto("/admin/tickets");
  await expect(
    adminPage
      .getByTestId("admin-ticket-description")
      .filter({ hasText: issue }),
  ).toBeVisible();
});
