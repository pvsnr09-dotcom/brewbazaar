import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

const PROTECTED_PATHS = ["/cart", "/checkout", "/orders", "/account"] as const;
const LEAK = /passwordHash|password_hash|\$2[aby]\$\d{2}\$/;

/** Accounts created here match e2e+…@example.com and are deleted by global-teardown.ts. */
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

async function signUpViaApi(request: APIRequestContext) {
  const email = e2eEmail();
  const response = await request.post("/api/auth/signup", {
    data: { email, password: PASSWORD },
  });
  expect(response.status()).toBe(201);
  return email;
}

test.describe("auth", () => {
  test("sign up, log out, log back in", async ({ page, context }) => {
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

  test("a wrong password shows one generic message", async ({ page }) => {
    await page.goto("/login");
    await page
      .getByTestId("login-email")
      .fill(`e2e+nobody-${randomUUID().slice(0, 6)}@example.com`);
    await page.getByTestId("login-password").fill("definitely-wrong-1");
    await page.getByTestId("login-submit").click();
    await expect(page.getByTestId("form-error")).toHaveText(
      "Email or password is incorrect.",
    );
    await expect(page).toHaveURL(/\/login$/);
  });

  for (const path of PROTECTED_PATHS) {
    test(`logged out: ${path} redirects to the login page`, async ({
      page,
      request,
    }) => {
      const raw = await request.get(path, { maxRedirects: 0 });
      expect(raw.status()).toBe(307);
      expect(raw.headers()["location"]).toBe(
        `/login?next=${encodeURIComponent(path)}`,
      );

      await page.goto(path);
      await expect(page).toHaveURL(
        new RegExp(`/login\\?next=${encodeURIComponent(path)}$`),
      );
      await expect(page.getByTestId("login-form")).toBeVisible();
    });
  }

  test("a USER can't open /admin (real 404) or call the admin API (403)", async ({
    page,
  }) => {
    await signUpViaApi(page.request);
    const response = await page.goto("/admin");
    expect(response?.status()).toBe(404);
    await expect(page.getByTestId("not-found")).toBeVisible();
    await expect(page.getByTestId("admin-dashboard")).toHaveCount(0);

    const api = await page.request.get("/api/admin/summary");
    expect(api.status()).toBe(403);

    await page.goto("/account");
    await expect(page.getByTestId("admin-link")).toHaveCount(0);
  });

  test("an ADMIN can open /admin and the admin API", async ({ page }) => {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    test.skip(!email || !password, "ADMIN_EMAIL / ADMIN_PASSWORD not set");

    const bodies = watchResponses(page);
    await page.goto("/login?next=%2Fadmin");
    await page.getByTestId("login-email").fill(email!);
    await page.getByTestId("login-password").fill(password!);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByTestId("admin-dashboard")).toBeVisible();

    const api = await page.request.get("/api/admin/summary");
    expect(api.status()).toBe(200);
    bodies.push(await api.text());

    // Leave no admin session behind.
    expect((await page.request.post("/api/auth/logout")).status()).toBe(200);
    expect(bodies.filter((b) => LEAK.test(b))).toEqual([]);
  });

  test("logging out invalidates the session on the server", async ({
    page,
    context,
    request,
  }) => {
    await signUpViaApi(page.request);
    const token = (await context.cookies()).find(
      (c) => c.name === "bb_session",
    )?.value;
    expect(token).toBeTruthy();

    const me = await page.request.get("/api/auth/me");
    expect(me.status()).toBe(200);
    expect(LEAK.test(await me.text())).toBe(false);

    expect((await page.request.post("/api/auth/logout")).status()).toBe(200);
    // Replay the old cookie from a separate client: the server must refuse it.
    const replay = await request.get("/api/auth/me", {
      headers: { cookie: `bb_session=${token}` },
    });
    expect(replay.status()).toBe(401);
  });
});
