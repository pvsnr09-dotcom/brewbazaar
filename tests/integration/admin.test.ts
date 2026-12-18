import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { GET as listOrdersRoute } from "@/app/api/admin/orders/route";
import {
  GET as getProductRoute,
  PATCH as patchProductRoute,
} from "@/app/api/admin/products/[id]/route";
import { POST as visibilityRoute } from "@/app/api/admin/products/[id]/visibility/route";
import {
  GET as listProductsRoute,
  POST as createProductRoute,
} from "@/app/api/admin/products/route";
import { db } from "@/lib/db";
import { listAdminProducts } from "@/server/admin-products";
import {
  getProductBySlug,
  getProductPacks,
  isProductVisible,
  searchProducts,
} from "@/server/products";
import { TEST_EMAIL_PATTERNS, deleteTestUsers } from "../support/test-db";
import { call, createPaidOrder, createTestProduct, newUser } from "./helpers";

// revalidateTag needs a Next.js request scope; record the calls instead.
const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidateTag,
}));

const stamp = randomUUID().slice(0, 8);
const PREFIX = `it-${stamp}`;

let admin: Awaited<ReturnType<typeof newUser>>;
let shopper: Awaited<ReturnType<typeof newUser>>;

function formBody(overrides: Record<string, unknown> = {}) {
  const name = `IT Admin Tea ${stamp}`;
  return {
    name,
    slug: `${PREFIX}-admin-tea`,
    type: "TEA",
    origin: "Nepal, Ilam",
    description: "A test tea created through the admin API.",
    tasteNotes: ["floral", "honey"],
    roastLevel: "",
    imageUrl: "",
    brewWaterMl: "200",
    brewTempC: "85",
    brewTimeSec: "180",
    price100: "399",
    stock100: "12",
    price250: "899.50",
    stock250: "6",
    ...overrides,
  };
}

const create = (body: unknown, token = admin.token, origin?: string) =>
  call(createProductRoute, "/api/admin/products", {
    method: "POST",
    body,
    token,
    origin,
  });

const patch = (id: string, body: unknown, token = admin.token) =>
  call(patchProductRoute, `/api/admin/products/${id}`, {
    method: "PATCH",
    body,
    token,
    params: { id },
  });

const setVisible = (id: string, active: unknown, token = admin.token) =>
  call(visibilityRoute, `/api/admin/products/${id}/visibility`, {
    method: "POST",
    body: { active },
    token,
    params: { id },
  });

beforeAll(async () => {
  admin = await newUser("ADMIN");
  shopper = await newUser("USER");
});

beforeEach(() => {
  revalidateTag.mockClear();
});

afterAll(async () => {
  await db.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
});

describe("admin: create a product", () => {
  it("creates a tea that appears in the store, with prices in paise and countries synced", async () => {
    const res = await create(formBody());
    expect(res.status).toBe(201);
    const slug = String(res.json.slug);
    expect(slug).toBe(`${PREFIX}-admin-tea`);

    const product = await getProductBySlug(slug);
    expect(product).not.toBeNull();
    expect(product!.type).toBe("TEA");
    expect(product!.roastLevel).toBeNull();
    expect(product!.imageUrl).toBe("/products/_placeholder-tea.svg");
    expect(product!.variants).toEqual([
      expect.objectContaining({ sizeGrams: 100, pricePaise: 39900, stock: 12 }),
      expect.objectContaining({ sizeGrams: 250, pricePaise: 89950, stock: 6 }),
    ]);

    const row = await db.product.findUniqueOrThrow({
      where: { slug },
      select: { originCountries: true, isActive: true },
    });
    expect(row.originCountries).toEqual(["Nepal"]);
    expect(row.isActive).toBe(true);

    // The catalogue's origin filter finds it straight away.
    const page = await searchProducts({
      q: undefined,
      type: "TEA",
      origins: ["Nepal"],
      tastes: [],
      roasts: [],
      page: 1,
    });
    expect(page.items.map((p) => p.slug)).toContain(slug);

    // The store's caches are expired for the list and this product.
    const tags = revalidateTag.mock.calls.map((c) => c[0]);
    expect(tags).toEqual(
      expect.arrayContaining(["products", `product:${slug}`]),
    );
  });

  it("creates a coffee with a roast and the matching placeholder, or a typed https image", async () => {
    const res = await create(
      formBody({
        name: `IT Admin Coffee ${stamp}`,
        slug: `${PREFIX}-admin-coffee`,
        type: "COFFEE",
        roastLevel: "DARK",
        origin: "India & Brazil",
      }),
    );
    expect(res.status).toBe(201);
    const coffee = await getProductBySlug(`${PREFIX}-admin-coffee`);
    expect(coffee!.roastLevel).toBe("DARK");
    expect(coffee!.imageUrl).toBe("/products/_placeholder-coffee-dark.svg");
    const row = await db.product.findUniqueOrThrow({
      where: { slug: `${PREFIX}-admin-coffee` },
      select: { originCountries: true },
    });
    expect(row.originCountries).toEqual(["India", "Brazil"]);

    const withImage = await create(
      formBody({
        name: `IT Admin Image ${stamp}`,
        slug: `${PREFIX}-admin-image`,
        imageUrl: "https://images.example.com/tea.jpg",
      }),
    );
    expect(withImage.status).toBe(201);
    expect((await getProductBySlug(`${PREFIX}-admin-image`))!.imageUrl).toBe(
      "https://images.example.com/tea.jpg",
    );
  });

  it.each<[string, Record<string, unknown>, string]>([
    [
      "a coffee without a roast",
      { type: "COFFEE", roastLevel: "" },
      "roastLevel",
    ],
    ["one taste note", { tasteNotes: ["floral"] }, "tasteNotes"],
    [
      "a note outside the vocabulary",
      { tasteNotes: ["floral", "salty"] },
      "tasteNotes",
    ],
    [
      "a 250 g price not above the 100 g price",
      { price250: "399" },
      "price250",
    ],
    ["a 250 g price at 2.5× or more", { price250: "997.50" }, "price250"],
    ["negative stock", { stock100: "-1" }, "stock100"],
    ["a price with three decimals", { price100: "1.999" }, "price100"],
    ["water outside 50–1000 ml", { brewWaterMl: "20" }, "brewWaterMl"],
    ["an http image", { imageUrl: "http://example.com/x.png" }, "imageUrl"],
    ["a slug that isn't kebab-case", { slug: "Bad Slug" }, "slug"],
  ])(
    "rejects %s with 400 and a field error (nothing saved)",
    async (_, change, field) => {
      const slug = `${PREFIX}-bad-${field.toLowerCase()}`;
      const res = await create(formBody({ slug, ...change }));
      expect(res.status).toBe(400);
      expect(res.json.error).toBe("invalid_input");
      expect(Object.keys(res.json.fieldErrors as object)).toContain(field);
      expect(await db.product.count({ where: { slug } })).toBe(0);
    },
  );

  it("rejects a slug that is already used (409)", async () => {
    const res = await create(formBody({ name: "Another name" }));
    expect(res.status).toBe(409);
    expect(res.json.error).toBe("slug_taken");
    expect(
      await db.product.count({ where: { slug: `${PREFIX}-admin-tea` } }),
    ).toBe(1);
  });

  it("ignores a client-sent price in paise or an id: only the form fields count", async () => {
    const res = await create(
      formBody({
        name: `IT Admin Sneaky ${stamp}`,
        slug: `${PREFIX}-admin-sneaky`,
        pricePaise: 1,
        id: "forced-id",
        isActive: false,
      }),
    );
    expect(res.status).toBe(201);
    const row = await db.product.findUniqueOrThrow({
      where: { slug: `${PREFIX}-admin-sneaky` },
      select: {
        id: true,
        isActive: true,
        variants: { select: { pricePaise: true } },
      },
    });
    expect(row.id).not.toBe("forced-id");
    expect(row.isActive).toBe(true);
    expect(row.variants.map((v) => v.pricePaise).sort()).toEqual([
      39900, 89950,
    ]);
  });
});

describe("admin: edit a product", () => {
  let product: Awaited<ReturnType<typeof createTestProduct>>;

  beforeAll(async () => {
    product = await createTestProduct(`${PREFIX}-edit`, { type: "COFFEE" });
  });

  it("changes price and stock; the store shows the new price", async () => {
    const res = await patch(
      product.id,
      formBody({
        slug: undefined,
        name: product.name,
        type: "COFFEE",
        roastLevel: "MEDIUM",
        origin: "Ethiopia, Yirgacheffe",
        price100: "450",
        stock100: "3",
        price250: "999",
        stock250: "0",
      }),
    );
    expect(res.status).toBe(200);
    expect(res.json.slug).toBe(product.slug);
    expect(await getProductPacks(product.slug)).toEqual([
      expect.objectContaining({ sizeGrams: 100, pricePaise: 45000, stock: 3 }),
      expect.objectContaining({ sizeGrams: 250, pricePaise: 99900, stock: 0 }),
    ]);
    const row = await db.product.findUniqueOrThrow({
      where: { id: product.id },
      select: { origin: true, originCountries: true, imageUrl: true },
    });
    expect(row.origin).toBe("Ethiopia, Yirgacheffe");
    expect(row.originCountries).toEqual(["Ethiopia"]);
    // Its own built-in image is kept when the image field is left empty.
    expect(row.imageUrl).toBe("/products/chikmagalur.svg");
    expect(revalidateTag.mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining(["products", `product:${product.slug}`]),
    );
  });

  it("needs the Confirm tick for a price change over 50%, and never saves a price below its minimum", async () => {
    const own = await createTestProduct(`${PREFIX}-confirm`, {
      type: "COFFEE",
    }); // 349 / 799
    const edit = (over: Record<string, unknown>) =>
      patch(
        own.id,
        formBody({
          slug: undefined,
          name: own.name,
          type: "COFFEE",
          roastLevel: "MEDIUM",
          price100: "349",
          price250: "799",
          ...over,
        }),
      );
    const unconfirmed = await edit({ price100: "149", price250: "349" });
    expect(unconfirmed.status).toBe(400);
    expect(JSON.stringify(unconfirmed.json)).toContain("more than 50%");
    expect((await getProductPacks(own.slug))?.[0]?.pricePaise).toBe(34900);

    const below = await edit({ price100: "349", min100: "400" });
    expect(below.status).toBe(400);
    expect(JSON.stringify(below.json)).toContain("min100");

    const confirmed = await edit({
      price100: "149",
      price250: "349",
      confirmPrice: "on",
      min100: "100",
    });
    expect(confirmed.status).toBe(200);
    const row = await db.productVariant.findFirstOrThrow({
      where: { productId: own.id, sizeGrams: 100 },
    });
    expect(row).toMatchObject({ pricePaise: 14900, minPricePaise: 10000 });
  });

  it("never changes the slug: a different slug is rejected and nothing changes", async () => {
    const before = await db.product.findUniqueOrThrow({
      where: { id: product.id },
      select: { slug: true, name: true },
    });
    const res = await patch(
      product.id,
      formBody({
        slug: `${PREFIX}-renamed`,
        name: "Renamed",
        type: "COFFEE",
        roastLevel: "MEDIUM",
      }),
    );
    expect(res.status).toBe(400);
    expect(Object.keys(res.json.fieldErrors as object)).toContain("slug");
    const after = await db.product.findUniqueOrThrow({
      where: { id: product.id },
      select: { slug: true, name: true },
    });
    expect(after).toEqual(before);
  });

  it("accepts the unchanged slug", async () => {
    const res = await patch(
      product.id,
      formBody({
        slug: product.slug,
        name: product.name,
        type: "COFFEE",
        roastLevel: "LIGHT",
      }),
    );
    expect(res.status).toBe(200);
  });

  it("rejects invalid edits with 400 and leaves the product unchanged", async () => {
    const before = await getProductPacks(product.slug);
    const res = await patch(
      product.id,
      formBody({
        slug: undefined,
        type: "COFFEE",
        roastLevel: "",
        price100: "0",
      }),
    );
    expect(res.status).toBe(400);
    expect(Object.keys(res.json.fieldErrors as object)).toEqual(
      expect.arrayContaining(["roastLevel", "price100"]),
    );
    expect(await getProductPacks(product.slug)).toEqual(before);
  });

  it("returns 404 for an unknown or malformed id", async () => {
    expect(
      (await patch("c".repeat(25), formBody({ slug: undefined }))).status,
    ).toBe(404);
    expect((await patch("../etc", formBody({ slug: undefined }))).status).toBe(
      404,
    );
    const get = await call(getProductRoute, "/api/admin/products/x", {
      token: admin.token,
      params: { id: "nope" },
    });
    expect(get.status).toBe(404);
  });
});

describe("admin: hide and show", () => {
  it("hides a product from the store and shows it again", async () => {
    const product = await createTestProduct(`${PREFIX}-hide`, { type: "TEA" });
    expect(await isProductVisible(product.slug)).toBe(true);

    const hide = await setVisible(product.id, false);
    expect(hide.status).toBe(200);
    expect(await isProductVisible(product.slug)).toBe(false);
    expect(await getProductBySlug(product.slug)).toBeNull();
    expect(revalidateTag.mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining(["products", `product:${product.slug}`]),
    );

    // Still listed for the admin, marked hidden.
    const listed = await listAdminProducts({ q: product.slug });
    expect(listed).toEqual([
      expect.objectContaining({ slug: product.slug, isActive: false }),
    ]);

    expect((await setVisible(product.id, true)).status).toBe(200);
    expect(await isProductVisible(product.slug)).toBe(true);
  });

  it("validates the body and the id", async () => {
    const product = await createTestProduct(`${PREFIX}-hide2`, { type: "TEA" });
    expect((await setVisible(product.id, "no")).status).toBe(400);
    expect((await setVisible("c".repeat(25), false)).status).toBe(404);
  });
});

describe("admin: lists", () => {
  it("lists every product with stock per pack, including hidden ones, with search and type", async () => {
    await createTestProduct(`${PREFIX}-listed-hidden`, {
      type: "TEA",
      isActive: false,
      stock: { small: 7, large: 2 },
    });
    const res = await call(
      listProductsRoute,
      `/api/admin/products?q=${PREFIX}-listed&type=TEA`,
      { token: admin.token },
    );
    expect(res.status).toBe(200);
    const products = res.json.products as {
      slug: string;
      isActive: boolean;
      packs: { sizeGrams: number; stock: number }[];
    }[];
    expect(products).toHaveLength(1);
    expect(products[0]!.isActive).toBe(false);
    expect(products[0]!.packs).toEqual([
      expect.objectContaining({ sizeGrams: 100, stock: 7 }),
      expect.objectContaining({ sizeGrams: 250, stock: 2 }),
    ]);

    const all = await listAdminProducts();
    expect(all.length).toBeGreaterThanOrEqual(30);
  });

  it("lists every customer's orders newest first, with email, snapshot items, total and filter", async () => {
    const product = await createTestProduct(`${PREFIX}-ordered`, {
      type: "TEA",
    });
    const buyer = await newUser("USER");
    const first = await createPaidOrder(buyer.id, product.small, product.name);
    const second = await createPaidOrder(buyer.id, product.small, product.name);

    const res = await call(listOrdersRoute, "/api/admin/orders?status=PAID", {
      token: admin.token,
    });
    expect(res.status).toBe(200);
    const orders = res.json.orders as {
      id: string;
      status: string;
      customerEmail: string;
      paymentRef: string;
      totalPaise: number;
      items: { productName: string; sizeGrams: number }[];
    }[];
    const ids = orders.map((o) => o.id);
    expect(ids.indexOf(second.id)).toBeLessThan(ids.indexOf(first.id));
    const mine = orders.find((o) => o.id === first.id)!;
    expect(mine).toMatchObject({
      status: "PAID",
      customerEmail: buyer.email,
      paymentRef: "mock_ok_integration",
      totalPaise: 34900,
    });
    expect(mine.items[0]).toMatchObject({
      productName: product.name,
      sizeGrams: 100,
    });
    expect(orders.every((o) => o.status === "PAID")).toBe(true);

    const failedOnly = await call(
      listOrdersRoute,
      "/api/admin/orders?status=FAILED",
      {
        token: admin.token,
      },
    );
    const failed = failedOnly.json.orders as { id: string; status: string }[];
    expect(failed.every((o) => o.status === "FAILED")).toBe(true);
    expect(failed.map((o) => o.id)).not.toContain(first.id);
  });
});

describe("admin: only admins", () => {
  it("rejects a USER session with 403 on every admin API, and changes nothing", async () => {
    const product = await createTestProduct(`${PREFIX}-guarded`, {
      type: "TEA",
    });
    const before = await db.product.findUniqueOrThrow({
      where: { id: product.id },
      select: { name: true, isActive: true, updatedAt: true },
    });
    const responses = await Promise.all([
      call(listProductsRoute, "/api/admin/products", { token: shopper.token }),
      create(formBody({ slug: `${PREFIX}-by-user` }), shopper.token),
      call(getProductRoute, `/api/admin/products/${product.id}`, {
        token: shopper.token,
        params: { id: product.id },
      }),
      patch(
        product.id,
        formBody({ slug: undefined, name: "Hacked" }),
        shopper.token,
      ),
      setVisible(product.id, false, shopper.token),
      call(listOrdersRoute, "/api/admin/orders", { token: shopper.token }),
    ]);
    expect(responses.map((r) => r.status)).toEqual([
      403, 403, 403, 403, 403, 403,
    ]);
    for (const r of responses) expect(r.json).toEqual({ error: "forbidden" });

    expect(
      await db.product.count({ where: { slug: `${PREFIX}-by-user` } }),
    ).toBe(0);
    expect(
      await db.product.findUniqueOrThrow({
        where: { id: product.id },
        select: { name: true, isActive: true, updatedAt: true },
      }),
    ).toEqual(before);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("rejects logged-out calls with 401 and cross-site writes with 403", async () => {
    expect((await call(listProductsRoute, "/api/admin/products")).status).toBe(
      401,
    );
    expect((await call(listOrdersRoute, "/api/admin/orders")).status).toBe(401);
    const anonymous = await call(createProductRoute, "/api/admin/products", {
      method: "POST",
      body: formBody({ slug: `${PREFIX}-anon` }),
    });
    expect(anonymous.status).toBe(401);
    expect(await db.product.count({ where: { slug: `${PREFIX}-anon` } })).toBe(
      0,
    );
    const crossSite = await create(
      formBody({ slug: `${PREFIX}-csrf` }),
      admin.token,
      "https://evil.example",
    );
    expect(crossSite.status).toBe(403);
    expect(await db.product.count({ where: { slug: `${PREFIX}-csrf` } })).toBe(
      0,
    );
  });
});
