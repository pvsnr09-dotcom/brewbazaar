import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { fixtures, logIn } from "./fixtures";

/**
 * Phase 6 hardening checks on every key page, at 390 px (phone) and 1280 px (laptop):
 * - no horizontal overflow,
 * - tap targets at least 44 × 44 px (inline links inside a sentence are exempt, as in WCAG 2.5.8),
 * - readable text (nothing below 12 px),
 * - axe: 0 serious or critical violations (WCAG 2.2 A/AA rules),
 * - 0 console errors and 0 uncaught page errors,
 * plus a full-page screenshot saved with the test results.
 * And one keyboard-only purchase: filter → product → grind → add to cart → checkout.
 */

type Who = "guest" | "viewer" | "admin";
type KeyPage = { name: string; who: Who; path: () => string; ready: string };

const KEY_PAGES: KeyPage[] = [
  { name: "home", who: "guest", path: () => "/", ready: "body" },
  {
    name: "products-filtered",
    who: "guest",
    path: () => "/products?type=COFFEE&taste=nutty",
    ready: '[data-testid="product-card"]',
  },
  {
    name: "tea-page",
    who: "guest",
    path: () => `/products/${fixtures().teaSlug}`,
    ready: '[data-testid="pack-selector"]',
  },
  {
    name: "coffee-page",
    who: "guest",
    path: () => `/products/${fixtures().productSlug}`,
    ready: '[data-testid="grind-selector"]',
  },
  {
    name: "reviewed-page",
    who: "guest",
    path: () => `/products/${fixtures().reviewed.slug}`,
    ready: '[data-testid="reviews"]',
  },
  {
    name: "taste-match",
    who: "guest",
    path: () => "/taste-match",
    ready: '[data-testid="taste-match-form"]',
  },
  {
    name: "login",
    who: "guest",
    path: () => "/login",
    ready: '[data-testid="login-form"]',
  },
  {
    name: "cart",
    who: "viewer",
    path: () => "/cart",
    ready: '[data-testid="cart-line"]',
  },
  {
    name: "checkout",
    who: "viewer",
    path: () => "/checkout",
    ready: '[data-testid="checkout-form"]',
  },
  {
    name: "orders",
    who: "viewer",
    path: () => "/orders",
    ready: '[data-testid="order-row"]',
  },
  {
    name: "order-detail",
    who: "viewer",
    path: () => `/orders/${fixtures().viewerOrderId}`,
    ready: '[data-testid="order-status"]',
  },
  {
    name: "account",
    who: "viewer",
    path: () => "/account",
    ready: '[data-testid="account-details"]',
  },
  {
    name: "admin-list",
    who: "admin",
    path: () => "/admin/products",
    ready: '[data-testid="admin-product-row"]',
  },
  {
    name: "admin-form",
    who: "admin",
    path: () => `/admin/products/${fixtures().adminEdit.id}/edit`,
    ready: '[data-testid="product-form"]',
  },
];

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const;

/** Collects console errors and uncaught exceptions for the whole test. */
function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  return errors;
}

type Offender = { what: string; size: string };

/** Interactive elements smaller than 44 × 44 px (CSS pixels), and text below 12 px. */
async function layoutProblems(page: Page) {
  return page.evaluate(() => {
    const MIN = 44;
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        r.width > 1 &&
        r.height > 1 &&
        style.visibility !== "hidden" &&
        style.display !== "none"
      );
    };
    const describe = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : ""} "${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 40)}"`;

    const small: { what: string; size: string }[] = [];
    const seen = new Set<Element>();
    const targets = document.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"]',
    );
    for (const el of targets) {
      // Checkboxes and radios are hit through their label.
      const target =
        el instanceof HTMLInputElement &&
        (el.type === "checkbox" || el.type === "radio")
          ? (el.closest("label") ?? el)
          : el;
      if (seen.has(target) || !visible(target)) continue;
      seen.add(target);
      // WCAG 2.5.8 exempts links inside a sentence of text.
      if (
        target.tagName === "A" &&
        getComputedStyle(target).display === "inline" &&
        (target.parentElement?.textContent ?? "").trim().length >
          (target.textContent ?? "").trim().length
      )
        continue;
      const r = target.getBoundingClientRect();
      if (r.width < MIN || r.height < MIN)
        small.push({
          what: describe(target),
          size: `${Math.round(r.width)}×${Math.round(r.height)}`,
        });
    }

    const tinyText: { what: string; size: string }[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !node.textContent?.trim() || !visible(parent)) continue;
      if (parent.closest(".sr-only, svg, script, style")) continue;
      const size = parseFloat(getComputedStyle(parent).fontSize);
      if (size < 12)
        tinyText.push({ what: describe(parent), size: `${size}px` });
    }

    const root = document.documentElement;
    // The deepest elements that stick out past the right edge (to say what overflows).
    // Content inside a horizontal scroll container (e.g. the admin table) is clipped there.
    const inScroller = (el: Element) => {
      for (
        let p = el.parentElement;
        p && p !== document.body;
        p = p.parentElement
      ) {
        const x = getComputedStyle(p).overflowX;
        if (x === "auto" || x === "scroll" || x === "hidden") return true;
      }
      return false;
    };
    const sticksOut = (el: Element) =>
      el.getBoundingClientRect().right > root.clientWidth + 1 &&
      !inScroller(el);
    const overflowing = [...document.body.querySelectorAll("*")]
      .filter((el) => sticksOut(el) && ![...el.children].some(sticksOut))
      .slice(0, 5)
      .map(describe);
    return {
      overflowPx: root.scrollWidth - root.clientWidth,
      overflowing,
      small,
      tinyText: tinyText.slice(0, 10),
    };
  });
}

async function loginAs(page: Page, who: Who) {
  const f = fixtures();
  if (who === "viewer") await logIn(page, f.users.viewer);
  if (who === "admin") await logIn(page, f.admin);
}

for (const keyPage of KEY_PAGES) {
  for (const size of WIDTHS) {
    test(`${keyPage.name} at ${size.width}px: no overflow, 44px targets, readable, axe clean, no console errors`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      const consoleErrors = watchConsole(page);
      await loginAs(page, keyPage.who);
      const response = await page.goto(keyPage.path());
      expect(response?.status()).toBe(200);
      await page.locator(keyPage.ready).first().waitFor();
      await page.waitForLoadState("networkidle");

      await page.screenshot({
        path: test.info().outputPath(`${keyPage.name}-${size.width}.png`),
        fullPage: true,
      });

      const problems = await layoutProblems(page);
      // Soft: report every kind of problem on the page, not just the first.
      expect
        .soft(
          {
            overflowPx: problems.overflowPx,
            overflowing: problems.overflowing,
          },
          "horizontal overflow",
        )
        .toEqual({ overflowPx: 0, overflowing: [] });
      expect
        .soft(problems.small, "tap targets under 44×44 px")
        .toEqual([] as Offender[]);
      expect
        .soft(problems.tinyText, "text under 12 px")
        .toEqual([] as Offender[]);

      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      const serious = axe.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => ({
          rule: v.id,
          impact: v.impact,
          nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
        }));
      expect.soft(serious, "axe serious/critical violations").toEqual([]);
      expect.soft(consoleErrors, "console errors").toEqual([]);
    });
  }
}

/** Presses Tab until `target` has focus (or fails after `max` presses). */
async function tabTo(page: Page, target: Locator, max = 150) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Couldn't reach ${target} with Tab in ${max} presses`);
}

/** The focused element (or the label it sits in) shows a visible focus outline. */
async function expectVisibleFocus(page: Page) {
  const visible = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return false;
    const shows = (node: Element | null) =>
      !!node &&
      (() => {
        const style = getComputedStyle(node);
        return (
          (style.outlineStyle !== "none" &&
            parseFloat(style.outlineWidth) > 0) ||
          style.boxShadow !== "none"
        );
      })();
    return shows(el) || shows(el.closest("label"));
  });
  expect(visible, "visible focus indicator").toBe(true);
}

test("keyboard only: filter → product → grind → add to cart → checkout", async ({
  page,
}) => {
  const { users, productSlug } = fixtures();
  await logIn(page, users.keyboard);
  const query = productSlug.split("-").slice(1, 3).join(" ");

  await page.goto("/products");
  await tabTo(page, page.getByTestId("filter-q"));
  await expectVisibleFocus(page);
  await page.keyboard.type(query);
  // The Type radio group: Tab lands on the checked option ("All"); arrows move and select.
  await tabTo(page, page.getByTestId("filter-type-ALL"));
  await expectVisibleFocus(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("filter-type-COFFEE")).toBeChecked();
  await tabTo(page, page.getByTestId("filter-submit"));
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/type=COFFEE/);

  // The search matches this run's fixture coffees; pick the shared test coffee by name.
  const card = page
    .getByTestId("product-card")
    .filter({ hasText: "E2E Test Coffee" });
  await expect(card).toHaveCount(1);
  await tabTo(page, card);
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/products/${productSlug}$`));

  // No grind yet: Add to cart is disabled and can't be reached.
  await expect(page.getByTestId("add-to-cart")).toBeDisabled();
  const firstGrind = page
    .getByTestId("grind-option-WHOLE_BEAN")
    .getByRole("radio");
  await tabTo(page, firstGrind);
  await expectVisibleFocus(page);
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByTestId("grind-option-FILTER").getByRole("radio"),
  ).toBeChecked();
  await tabTo(page, page.getByTestId("add-to-cart"));
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("cart-message")).toContainText(
    "Added 100 g · Filter",
  );

  await tabTo(page, page.getByTestId("view-cart"));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/cart$/);
  await tabTo(page, page.getByTestId("checkout-link"));
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/checkout$/);

  // Submitting empty: the errors are announced (role=alert) and the fields are marked invalid.
  await tabTo(page, page.getByTestId("place-order"));
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("checkout-error")).toContainText(
    "Check the highlighted fields",
  );
  await expect(page.getByTestId("checkout-fullName")).toHaveAttribute(
    "aria-invalid",
    "true",
  );

  const fields: [string, string][] = [
    ["checkout-fullName", "Keyboard Shopper"],
    ["checkout-phone", "9876543210"],
    ["checkout-line1", "7 Residency Road"],
    ["checkout-city", "Bengaluru"],
    ["checkout-pincode", "560025"],
    ["checkout-cardNumber", "4242424242424242"],
    ["checkout-expiry", "12/30"],
    ["checkout-cvc", "123"],
  ];
  for (const [testId, value] of fields) {
    const field = page.getByTestId(testId);
    await tabTo(page, field);
    await expectVisibleFocus(page);
    await page.keyboard.press("Control+A");
    await page.keyboard.type(value);
  }
  await tabTo(page, page.getByTestId("checkout-state"));
  await page.keyboard.type("Karnataka");
  await expect(page.getByTestId("checkout-state")).toHaveValue("Karnataka");

  await tabTo(page, page.getByTestId("place-order"));
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/orders\/[a-z0-9]+\?placed=1$/, {
    timeout: 15_000,
  });
  await expect(page.getByTestId("order-status")).toHaveText("Paid");
});

test("security headers are sent on pages, APIs, redirects and 404s", async ({
  request,
}) => {
  for (const path of [
    "/",
    "/products",
    "/api/health",
    "/cart",
    "/no-such-page",
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    const headers = response.headers();
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["content-security-policy"], path).toContain(
      "frame-ancestors 'none'",
    );
    expect(headers["permissions-policy"], path).toBe(
      "geolocation=(self), camera=(), microphone=()",
    );
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
});
