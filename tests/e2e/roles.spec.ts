import {
  type APIRequestContext,
  expect,
  request as playwrightRequest,
  test,
} from "@playwright/test";
import { fixtures } from "./fixtures";

/**
 * Phase 7a: "Roles and private pages", one test per clause of the brief's "Done when":
 *
 *   Every user has a role, user or admin, saved in the database. Only an admin can open the admin
 *   pages or do admin actions, even by typing the admin page address directly. Cart, checkout and
 *   order history need a login; a logged-out visitor is sent to the login page. A user cannot see
 *   another user's order, even by changing the order id in the URL.
 *
 * API checks use plain HTTP clients (no browser), so nothing relies on links being hidden.
 */

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

/** An HTTP client (no browser) logged in through the API, or logged out. */
async function client(user?: { email: string; password: string }) {
  const api = await playwrightRequest.newContext({ baseURL });
  if (user) {
    const login = await api.post("/api/auth/login", {
      data: { email: user.email, password: user.password },
    });
    expect(login.status(), "login").toBe(200);
  }
  return api;
}

async function adminCalls(api: APIRequestContext, productId: string) {
  const calls: [string, () => Promise<{ status(): number }>][] = [
    ["GET /api/admin/summary", () => api.get("/api/admin/summary")],
    ["GET /api/admin/products", () => api.get("/api/admin/products")],
    [
      "POST /api/admin/products",
      () => api.post("/api/admin/products", { data: { name: "E2E hack" } }),
    ],
    [
      "GET /api/admin/products/[id]",
      () => api.get(`/api/admin/products/${productId}`),
    ],
    [
      "PATCH /api/admin/products/[id]",
      () =>
        api.patch(`/api/admin/products/${productId}`, { data: { name: "x" } }),
    ],
    [
      "POST /api/admin/products/[id]/visibility",
      () =>
        api.post(`/api/admin/products/${productId}/visibility`, {
          data: { active: false },
        }),
    ],
    ["GET /api/admin/orders", () => api.get("/api/admin/orders")],
  ];
  const results: Record<string, number> = {};
  for (const [name, call] of calls) results[name] = (await call()).status();
  return results;
}

test("every user has a role, USER or ADMIN, saved in the database", async () => {
  const { db } = await import("../../src/lib/db");
  try {
    // The column is NOT NULL with a USER default, and every row holds one of the two roles.
    const [column] = await db.$queryRaw<
      { is_nullable: string; column_default: string | null }[]
    >`SELECT is_nullable, column_default FROM information_schema.columns
      WHERE table_name = 'user' AND column_name = 'role'`;
    expect(column?.is_nullable).toBe("NO");
    expect(column?.column_default).toContain("USER");
    const roles = await db.$queryRaw<{ role: string; n: bigint }[]>`
      SELECT role::text AS role, count(*) AS n FROM "user" GROUP BY role`;
    expect(roles.length).toBeGreaterThan(0);
    for (const row of roles) expect(["USER", "ADMIN"]).toContain(row.role);

    // The fixture accounts: shoppers are USER, the admin is ADMIN.
    const { users, admin } = fixtures();
    const stored = await db.user.findMany({
      where: { email: { in: [users.prober.email, admin.email] } },
      select: { email: true, role: true },
    });
    expect(Object.fromEntries(stored.map((u) => [u.email, u.role]))).toEqual({
      [users.prober.email]: "USER",
      [admin.email]: "ADMIN",
    });
  } finally {
    await db.$disconnect();
  }

  // The server reports the stored role, never the password hash.
  const api = await client(fixtures().users.prober);
  const me = await api.get("/api/auth/me");
  const body = await me.json();
  expect(body.user.role).toBe("USER");
  expect(JSON.stringify(body)).not.toMatch(/password/i);
  await api.dispose();
});

test("a USER typing any /admin address directly gets a 404", async ({
  page,
}) => {
  const { users, adminEdit } = fixtures();
  const login = await page.request.post("/api/auth/login", {
    data: { email: users.prober.email, password: users.prober.password },
  });
  expect(login.status()).toBe(200);
  for (const path of [
    "/admin",
    "/admin/",
    "/admin/products",
    "/admin/products?q=assam",
    "/admin/products/new",
    `/admin/products/${adminEdit.id}/edit`,
    "/admin/orders",
    "/admin/orders?status=PAID",
    "/admin/does-not-exist",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByTestId("not-found")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(
      0,
    );
  }
});

test("every admin action and API called directly with a USER session is rejected (403)", async () => {
  const { users, adminEdit } = fixtures();
  const api = await client(users.prober);
  const results = await adminCalls(api, adminEdit.id);
  expect(results).toEqual(
    Object.fromEntries(Object.keys(results).map((k) => [k, 403])),
  );
  await api.dispose();

  // Nothing changed: the product is still visible in the shop with its name.
  const guest = await client();
  const page = await guest.get(`/products/${adminEdit.slug}`);
  expect(page.status()).toBe(200);
  expect(await page.text()).toContain("E2E Admin edit");
  await guest.dispose();
});

test("logged out, the admin pages go to login and the admin APIs answer 401", async () => {
  const { adminEdit } = fixtures();
  const api = await client();
  for (const path of ["/admin", "/admin/products", "/admin/orders"]) {
    const response = await api.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(response.headers()["location"]).toBe(
      `/login?next=${encodeURIComponent(path)}`,
    );
  }
  const results = await adminCalls(api, adminEdit.id);
  expect(results).toEqual(
    Object.fromEntries(Object.keys(results).map((k) => [k, 401])),
  );
  await api.dispose();
});

test("cart, checkout and order history need a login; logged-out visitors go to the login page", async ({
  page,
}) => {
  const { viewerOrderId } = fixtures();
  const api = await client();
  for (const path of [
    "/cart",
    "/checkout",
    "/orders",
    `/orders/${viewerOrderId}`,
    "/account",
  ]) {
    const response = await api.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(response.headers()["location"], path).toBe(
      `/login?next=${encodeURIComponent(path)}`,
    );
  }
  // The data APIs behind them refuse too.
  expect((await api.get("/api/cart")).status()).toBe(401);
  expect((await api.post("/api/cart/items", { data: {} })).status()).toBe(401);
  expect((await api.post("/api/checkout", { data: {} })).status()).toBe(401);
  expect((await api.get(`/api/orders/${viewerOrderId}`)).status()).toBe(401);
  await api.dispose();

  // In a browser, the visitor lands on the login form and returns after logging in.
  await page.goto("/orders");
  await expect(page).toHaveURL(/\/login\?next=%2Forders$/);
  await expect(page.getByTestId("login-form")).toBeVisible();
});

test("a user can't see another user's order by changing the order id in the URL", async ({
  page,
}) => {
  const { users, otherOrderId, viewerOrderId } = fixtures();
  const api = await client(users.prober);
  // Page and API: another user's order and a made-up id look the same (404).
  for (const id of [otherOrderId, viewerOrderId, "c".repeat(25)]) {
    expect(
      (await api.get(`/orders/${id}`, { maxRedirects: 0 })).status(),
      id,
    ).toBe(404);
    expect((await api.get(`/api/orders/${id}`)).status(), id).toBe(404);
  }
  await api.dispose();

  // The owner can see it.
  const owner = await client(users.viewer);
  expect((await owner.get(`/api/orders/${viewerOrderId}`)).status()).toBe(200);
  await owner.dispose();

  // In a browser: the 404 page, and no order details.
  const login = await page.request.post("/api/auth/login", {
    data: { email: users.prober.email, password: users.prober.password },
  });
  expect(login.status()).toBe(200);
  const response = await page.goto(`/orders/${otherOrderId}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByTestId("not-found")).toBeVisible();
  await expect(page.getByTestId("order-status")).toHaveCount(0);
});
