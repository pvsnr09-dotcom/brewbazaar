import { randomUUID } from "node:crypto";
import type { Db } from "../../src/lib/db";
import { originCountries } from "../../src/lib/origin";
import { hashPassword } from "../../src/server/auth/password";

/**
 * Test data the E2E suite needs, created directly in the database the target site uses (the test
 * DB locally, production for live runs) and deleted afterwards. Everything is clearly marked:
 * users are e2e+…@example.com, products have the slug prefix "e2e-".
 */
export const E2E_EMAIL = /^e2e\+[a-z0-9-]+@example\.com$/;
export const E2E_PRODUCT_PREFIX = "e2e-";

export type E2eUser = { email: string; password: string };

/** Support tickets by e2e users (by id, or by email once the user is gone). */
function e2eTickets(ids: string[], users: { email: string }[]) {
  return {
    OR: [{ userId: { in: ids } }, { email: { in: users.map((u) => u.email) } }],
  };
}

/** Price alerts raised by E2E products (their names all start "E2E "). */
const E2E_ALERT = {
  OR: [
    { productName: { startsWith: "E2E " } },
    { variant: { product: { slug: { startsWith: E2E_PRODUCT_PREFIX } } } },
  ],
};

/** One user per scenario, so tests running in parallel never share a cart or orders. */
export const E2E_USER_ROLES = [
  "shopper", // full purchase flow
  "auth", // auth.spec.ts
  "other", // owns otherOrderId (another user's order → 404)
  "extra", // empty cart → checkout blocked
  "decliner", // declined card
  "returner", // logged-out add to cart → login → back
  "keeper", // cart survives logout/login
  "doubler", // double-click on Place order
  "prober", // API-level checks that must not change any cart
  "viewer", // has a cart line and an order: page scans (axe, mobile, console)
  "keyboard", // keyboard-only purchase
  "donewhen", // tests/e2e/done-when.spec.ts
  "corecart", // core-features: cart saved per user
  "corebuyer", // core-features: checkout and order history
  "locator", // 7b: "Use my location" on checkout (has a cart line, never places an order)
  "reviewer1", // 7c: bought `reviewed`, already reviewed it (5 stars)
  "reviewer2", // 7c: bought `reviewed`, already reviewed it (4 stars)
  "reviewer3", // 7c: bought `reviewed`, writes the 3rd review in the test
  "subscriber", // 7e: subscribes to `subscribable` in the test, then cancels
  "blocked", // 9.1: has `cheap` (₹1) in the cart; checkout is blocked by the price guard
  "couponer", // extras 2: has 2 × 100 g of `coupontea` in the cart, applies a coupon
  "chatter", // extras 2: reports an issue through the chat
] as const;
export type E2eUserRole = (typeof E2E_USER_ROLES)[number];

export type E2eFixtures = {
  users: Record<E2eUserRole, E2eUser>;
  /** Coffee: 100 g stock 50, 250 g stock 4 (so "Only N left" shows the stock drop). */
  productSlug: string;
  /** Tea: both packs stock 50. */
  teaSlug: string;
  /** A PAID order that belongs to users.other. */
  otherOrderId: string;
  /** An ADMIN account (e2e+…-admin@example.com), deleted by the teardown like the others. */
  admin: E2eUser;
  /** Products only the admin tests change: one to edit, one to hide. */
  adminEdit: { id: string; slug: string };
  adminHide: { id: string; slug: string };
  /** A PAID order owned by users.viewer (who also has one tea line in the cart). */
  viewerOrderId: string;
  /** Coffee only done-when.spec.ts buys: 100 g stock 30, 250 g stock 5. */
  doneWhen: { slug: string; name: string; small: string; large: string };
  /** 7c: a tea bought (PAID) by reviewer1–3; reviewer1 and reviewer2 have reviewed it. */
  reviewed: { slug: string; name: string };
  /** 7e: a coffee only the subscription test buys (100 g stock 10, 250 g stock 10). */
  subscribable: { slug: string; name: string };
  /** 9.1: a coffee whose 100 g pack costs ₹1 (below the ₹50 floor); in users.blocked's cart. */
  cheap: { slug: string; name: string };
  /** 9.2: a tea with a YouTube video ID, and one without. */
  video: { slug: string; videoId: string };
  noVideo: { slug: string };
  /** 10.1: a tea whose only 100 g batch expires in 20 days (25% off). */
  markdown: { slug: string };
};

/** A plain test product with both packs (prices in paise, floor 50% unless given). */
async function plainProduct(
  db: Db,
  slug: string,
  name: string,
  {
    type = "TEA",
    prices = [29900, 64900],
    mins,
    stock = [10, 10],
    youtubeVideoId = null,
  }: {
    type?: "TEA" | "COFFEE";
    prices?: [number, number];
    mins?: [number, number];
    stock?: [number, number];
    youtubeVideoId?: string | null;
  } = {},
) {
  const origin = "India, E2E Test Estate";
  return db.product.create({
    data: {
      slug,
      name,
      type,
      origin,
      originCountries: originCountries(origin),
      description:
        "Automated-test product, created and deleted by the E2E suite. Not for sale.",
      tasteNotes: ["nutty", "caramel"],
      roastLevel: type === "COFFEE" ? "MEDIUM" : null,
      imageUrl:
        type === "COFFEE"
          ? "/products/_placeholder-coffee-medium.svg"
          : "/products/_placeholder-tea.svg",
      brewWaterMl: 250,
      brewTempC: 90,
      brewTimeSec: 240,
      youtubeVideoId,
      variants: {
        create: [
          {
            sizeGrams: 100,
            pricePaise: prices[0],
            minPricePaise: mins?.[0] ?? Math.ceil(prices[0] / 2),
            stock: stock[0],
          },
          {
            sizeGrams: 250,
            pricePaise: prices[1],
            minPricePaise: mins?.[1] ?? Math.ceil(prices[1] / 2),
            stock: stock[1],
          },
        ],
      },
    },
    select: {
      id: true,
      slug: true,
      variants: {
        orderBy: { sizeGrams: "asc" },
        select: { id: true, sizeGrams: true },
      },
    },
  });
}

export const FIXTURES_ENV = "E2E_FIXTURES";

/** USERs for the tests, a test coffee, a test tea and an order owned by users.other. */
export async function createE2eFixtures(db: Db): Promise<E2eFixtures> {
  const stamp = `${Date.now()}-${randomUUID().slice(0, 6)}`;
  const users = {} as E2eFixtures["users"];
  const ids = {} as Record<E2eUserRole, string>;
  for (const role of E2E_USER_ROLES) {
    const email = `e2e+${stamp}-${role}@example.com`;
    const password = `e2e-${randomUUID()}`;
    const user = await db.user.create({
      data: { email, passwordHash: await hashPassword(password), role: "USER" },
      select: { id: true },
    });
    users[role] = { email, password };
    ids[role] = user.id;
  }

  const productSlug = `${E2E_PRODUCT_PREFIX}${stamp}-coffee`;
  const origin = "India, E2E Test Estate";
  await db.product.create({
    data: {
      slug: productSlug,
      name: `E2E Test Coffee ${stamp}`,
      type: "COFFEE",
      origin,
      originCountries: originCountries(origin),
      description:
        "Automated-test product, created and deleted by the E2E suite. Not for sale.",
      tasteNotes: ["nutty", "caramel"],
      roastLevel: "MEDIUM",
      imageUrl: "/products/chikmagalur.svg",
      brewWaterMl: 250,
      brewTempC: 93,
      brewTimeSec: 240,
      variants: {
        create: [
          {
            sizeGrams: 100,
            pricePaise: 29900,
            minPricePaise: 14950,
            stock: 50,
          },
          { sizeGrams: 250, pricePaise: 64900, minPricePaise: 32450, stock: 4 },
        ],
      },
    },
  });

  const teaSlug = `${E2E_PRODUCT_PREFIX}${stamp}-tea`;
  const tea = await db.product.create({
    data: {
      slug: teaSlug,
      name: `E2E Test Tea ${stamp}`,
      type: "TEA",
      origin,
      originCountries: originCountries(origin),
      description:
        "Automated-test product, created and deleted by the E2E suite. Not for sale.",
      tasteNotes: ["malty", "honey"],
      roastLevel: null,
      imageUrl: "/products/assam-ctc.svg",
      brewWaterMl: 200,
      brewTempC: 95,
      brewTimeSec: 240,
      variants: {
        create: [
          {
            sizeGrams: 100,
            pricePaise: 24900,
            minPricePaise: 12450,
            stock: 50,
          },
          {
            sizeGrams: 250,
            pricePaise: 54900,
            minPricePaise: 27450,
            stock: 50,
          },
        ],
      },
    },
    select: { variants: { where: { sizeGrams: 100 }, select: { id: true } } },
  });

  // Another user's order, created directly (no stock change), for the ownership test.
  const otherOrder = await db.order.create({
    data: {
      userId: ids.other,
      status: "PAID",
      totalPaise: 24900,
      fullName: "E2E Other",
      phone: "9876543210",
      line1: "1 Test Street",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      paymentRef: "mock_ok_e2efixture",
      idempotencyKey: randomUUID(),
      items: {
        create: [
          {
            variantId: tea.variants[0]!.id,
            productName: `E2E Test Tea ${stamp}`,
            sizeGrams: 100,
            grind: null,
            unitPricePaise: 24900,
            quantity: 1,
          },
        ],
      },
    },
    select: { id: true },
  });

  // Viewer: one tea line in the cart and one PAID order, so cart, checkout and order pages
  // have content for the accessibility, mobile and console checks.
  const teaPack = tea.variants[0]!.id;
  await db.cart.create({
    data: {
      userId: ids.viewer,
      items: { create: [{ variantId: teaPack, grind: null, quantity: 1 }] },
    },
  });
  await db.cart.create({
    data: {
      userId: ids.locator,
      items: { create: [{ variantId: teaPack, grind: null, quantity: 1 }] },
    },
  });
  const viewerOrder = await db.order.create({
    data: {
      userId: ids.viewer,
      status: "PAID",
      totalPaise: 24900,
      fullName: "E2E Viewer",
      phone: "9876543210",
      line1: "1 Test Street",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      paymentRef: "mock_ok_e2eviewer",
      idempotencyKey: randomUUID(),
      items: {
        create: [
          {
            variantId: teaPack,
            productName: `E2E Test Tea ${stamp}`,
            sizeGrams: 100,
            grind: null,
            unitPricePaise: 24900,
            quantity: 1,
          },
        ],
      },
    },
    select: { id: true },
  });

  const doneWhenName = `E2E Done When Coffee ${stamp}`;
  const doneWhenProduct = await db.product.create({
    data: {
      slug: `${E2E_PRODUCT_PREFIX}${stamp}-donewhen`,
      name: doneWhenName,
      type: "COFFEE",
      origin,
      originCountries: originCountries(origin),
      description:
        "Automated-test product, created and deleted by the E2E suite. Not for sale.",
      tasteNotes: ["chocolatey", "nutty"],
      roastLevel: "MEDIUM_DARK",
      imageUrl: "/products/_placeholder-coffee-medium-dark.svg",
      brewWaterMl: 250,
      brewTempC: 93,
      brewTimeSec: 240,
      variants: {
        create: [
          {
            sizeGrams: 100,
            pricePaise: 31900,
            minPricePaise: 15950,
            stock: 30,
          },
          { sizeGrams: 250, pricePaise: 69900, minPricePaise: 34950, stock: 5 },
        ],
      },
    },
    select: {
      slug: true,
      variants: { select: { id: true, sizeGrams: true } },
    },
  });
  const doneWhenPack = (size: number) =>
    doneWhenProduct.variants.find((v) => v.sizeGrams === size)!.id;

  const adminPassword = `e2e-${randomUUID()}`;
  const admin = {
    email: `e2e+${stamp}-admin@example.com`,
    password: adminPassword,
  };
  await db.user.create({
    data: {
      email: admin.email,
      passwordHash: await hashPassword(adminPassword),
      role: "ADMIN",
    },
  });

  const adminProduct = async (suffix: string) => {
    const slug = `${E2E_PRODUCT_PREFIX}${stamp}-${suffix}`;
    const product = await db.product.create({
      data: {
        slug,
        name: `E2E Admin ${suffix} ${stamp}`,
        type: "TEA",
        origin,
        originCountries: originCountries(origin),
        description:
          "Automated-test product, created and deleted by the E2E suite. Not for sale.",
        tasteNotes: ["grassy", "citrus"],
        roastLevel: null,
        imageUrl: "/products/_placeholder-tea.svg",
        brewWaterMl: 200,
        brewTempC: 80,
        brewTimeSec: 120,
        variants: {
          create: [
            {
              sizeGrams: 100,
              pricePaise: 25900,
              minPricePaise: 12950,
              stock: 10,
            },
            {
              sizeGrams: 250,
              pricePaise: 55900,
              minPricePaise: 27950,
              stock: 10,
            },
          ],
        },
      },
      select: { id: true, slug: true },
    });
    return product;
  };

  // 7c: a product with 3 buyers and 2 reviews, so the 3rd review (written in the test) triggers
  // the AI summary.
  const reviewedName = `E2E Reviewed Tea ${stamp}`;
  const reviewed = await db.product.create({
    data: {
      slug: `${E2E_PRODUCT_PREFIX}${stamp}-reviewed`,
      name: reviewedName,
      type: "TEA",
      origin,
      originCountries: originCountries(origin),
      description:
        "Automated-test product, created and deleted by the E2E suite. Not for sale.",
      tasteNotes: ["floral", "fruity"],
      roastLevel: null,
      imageUrl: "/products/_placeholder-tea.svg",
      brewWaterMl: 200,
      brewTempC: 85,
      brewTimeSec: 180,
      variants: {
        create: [
          {
            sizeGrams: 100,
            pricePaise: 29900,
            minPricePaise: 14950,
            stock: 10,
          },
          {
            sizeGrams: 250,
            pricePaise: 64900,
            minPricePaise: 32450,
            stock: 10,
          },
        ],
      },
    },
    select: {
      id: true,
      slug: true,
      variants: { where: { sizeGrams: 100 }, select: { id: true } },
    },
  });
  // 7e: its own stock, so subscribing never changes what other tests see.
  const subscribableName = `E2E Subscription Coffee ${stamp}`;
  const subscribable = await db.product.create({
    data: {
      slug: `${E2E_PRODUCT_PREFIX}${stamp}-subscribable`,
      name: subscribableName,
      type: "COFFEE",
      origin,
      originCountries: originCountries(origin),
      description:
        "Automated-test product, created and deleted by the E2E suite. Not for sale.",
      tasteNotes: ["chocolate", "nutty"],
      roastLevel: "MEDIUM",
      imageUrl: "/products/_placeholder-coffee-medium.svg",
      brewWaterMl: 250,
      brewTempC: 93,
      brewTimeSec: 240,
      variants: {
        create: [
          {
            sizeGrams: 100,
            pricePaise: 34900,
            minPricePaise: 17450,
            stock: 10,
          },
          {
            sizeGrams: 250,
            pricePaise: 79900,
            minPricePaise: 39950,
            stock: 10,
          },
        ],
      },
    },
    select: { slug: true },
  });

  // 9.1: a pack priced below the ₹50 floor (set straight in the DB, as a typo would be).
  const cheapName = `E2E Cheap Coffee ${stamp}`;
  const cheap = await plainProduct(
    db,
    `${E2E_PRODUCT_PREFIX}${stamp}-cheap`,
    cheapName,
    { type: "COFFEE", prices: [100, 200], mins: [100, 200] },
  );
  await db.cart.create({
    data: {
      userId: ids.blocked,
      items: {
        create: [
          { variantId: cheap.variants[0]!.id, grind: "FILTER", quantity: 1 },
        ],
      },
    },
  });
  // 9.2: product video facade.
  const videoId = "e2eVideo001";
  const video = await plainProduct(
    db,
    `${E2E_PRODUCT_PREFIX}${stamp}-video`,
    `E2E Video Tea ${stamp}`,
    { youtubeVideoId: videoId },
  );
  const noVideo = await plainProduct(
    db,
    `${E2E_PRODUCT_PREFIX}${stamp}-novideo`,
    `E2E No Video Tea ${stamp}`,
  );

  // 10.1: expiry markdown.
  const markdown = await plainProduct(
    db,
    `${E2E_PRODUCT_PREFIX}${stamp}-markdown`,
    `E2E Markdown Tea ${stamp}`,
    { stock: [6, 10] },
  );
  await db.stockBatch.create({
    data: {
      variantId: markdown.variants[0]!.id,
      quantity: 6,
      expiresAt: new Date(Date.now() + 20 * 86_400_000),
    },
  });

  // Extras 2: the couponer's cart (2 × 100 g of a plain tea at ₹299 = ₹598).
  const couponTea = await plainProduct(
    db,
    `${E2E_PRODUCT_PREFIX}${stamp}-coupontea`,
    `E2E Coupon Tea ${stamp}`,
  );
  await db.cart.create({
    data: {
      userId: ids.couponer,
      items: {
        create: [
          { variantId: couponTea.variants[0]!.id, grind: null, quantity: 2 },
        ],
      },
    },
  });

  const reviewers = ["reviewer1", "reviewer2", "reviewer3"] as const;
  for (const role of reviewers) {
    await db.user.update({
      where: { id: ids[role] },
      data: { name: `E2E ${role}` },
    });
    await db.order.create({
      data: {
        userId: ids[role],
        status: "PAID",
        totalPaise: 29900,
        fullName: `E2E ${role}`,
        phone: "9876543210",
        line1: "1 Test Street",
        city: "Bengaluru",
        state: "Karnataka",
        pincode: "560001",
        paymentRef: `mock_ok_e2e${role}`,
        idempotencyKey: randomUUID(),
        items: {
          create: [
            {
              variantId: reviewed.variants[0]!.id,
              productName: reviewedName,
              sizeGrams: 100,
              grind: null,
              unitPricePaise: 29900,
              quantity: 1,
            },
          ],
        },
      },
    });
  }
  await db.review.createMany({
    data: [
      {
        userId: ids.reviewer1,
        productId: reviewed.id,
        rating: 5,
        body: "Fragrant and bright, with a lovely floral finish. My new favourite.",
      },
      {
        userId: ids.reviewer2,
        productId: reviewed.id,
        rating: 4,
        body: "Fruity and smooth. A little light for me, but very pleasant.",
      },
    ],
  });

  return {
    users,
    productSlug,
    teaSlug,
    otherOrderId: otherOrder.id,
    admin,
    adminEdit: await adminProduct("edit"),
    adminHide: await adminProduct("hide"),
    viewerOrderId: viewerOrder.id,
    doneWhen: {
      slug: doneWhenProduct.slug,
      name: doneWhenName,
      small: doneWhenPack(100),
      large: doneWhenPack(250),
    },
    reviewed: { slug: reviewed.slug, name: reviewedName },
    subscribable: { slug: subscribable.slug, name: subscribableName },
    cheap: { slug: cheap.slug, name: cheapName },
    video: { slug: video.slug, videoId },
    noVideo: { slug: noVideo.slug },
    markdown: { slug: markdown.slug },
  };
}

/** Counts of everything the E2E suite may leave behind (all should be 0 after teardown). */
export async function countE2eLeftovers(db: Db) {
  const users = (
    await db.user.findMany({
      where: { email: { endsWith: "@example.com" } },
      select: { id: true, email: true },
    })
  ).filter((u) => E2E_EMAIL.test(u.email));
  const ids = users.map((u) => u.id);
  const e2eProduct = { slug: { startsWith: E2E_PRODUCT_PREFIX } };
  const [
    products,
    orders,
    sessions,
    reviews,
    summaries,
    subscriptions,
    priceAlerts,
    tickets,
    coupons,
  ] = await Promise.all([
    db.product.count({ where: e2eProduct }),
    db.order.count({ where: { userId: { in: ids } } }),
    db.session.count({ where: { userId: { in: ids } } }),
    db.review.count({
      where: { OR: [{ userId: { in: ids } }, { product: e2eProduct }] },
    }),
    db.reviewSummary.count({ where: { product: e2eProduct } }),
    db.subscription.count({
      where: {
        OR: [{ userId: { in: ids } }, { variant: { product: e2eProduct } }],
      },
    }),
    db.priceAlert.count({ where: E2E_ALERT }),
    db.supportTicket.count({ where: e2eTickets(ids, users) }),
    db.coupon.count({ where: { code: { startsWith: "E2E" } } }),
  ]);
  return {
    e2eUsers: users.length,
    e2eProducts: products,
    e2eOrders: orders,
    e2eSessions: sessions,
    e2eReviews: reviews,
    e2eSummaries: summaries,
    e2eSubscriptions: subscriptions,
    e2ePriceAlerts: priceAlerts,
    e2eTickets: tickets,
    e2eCoupons: coupons,
  };
}

/**
 * Deletes e2e data in a safe order: reviews and summaries first (by e2e users or on e2e
 * products), then subscriptions (of e2e users or to e2e products), then the e2e users' orders (Order → User is RESTRICT), then the users (carts and
 * sessions cascade), then e2e- products (packs cascade; order lines that referenced them keep
 * their snapshot and get variantId = NULL).
 */
export async function deleteE2eData(db: Db) {
  const users = (
    await db.user.findMany({
      where: { email: { endsWith: "@example.com" } },
      select: { id: true, email: true },
    })
  ).filter((u) => E2E_EMAIL.test(u.email));
  const ids = users.map((u) => u.id);
  const e2eProduct = { slug: { startsWith: E2E_PRODUCT_PREFIX } };
  const reviews = await db.review.deleteMany({
    where: { OR: [{ userId: { in: ids } }, { product: e2eProduct }] },
  });
  const summaries = await db.reviewSummary.deleteMany({
    where: { product: e2eProduct },
  });
  const subscriptions = await db.subscription.deleteMany({
    where: {
      OR: [{ userId: { in: ids } }, { variant: { product: e2eProduct } }],
    },
  });
  const alerts = await db.priceAlert.deleteMany({ where: E2E_ALERT });
  const tickets = await db.supportTicket.deleteMany({
    where: e2eTickets(ids, users),
  });
  const coupons = await db.coupon.deleteMany({
    where: { code: { startsWith: "E2E" } },
  });
  const orders = await db.order.deleteMany({ where: { userId: { in: ids } } });
  const removedUsers = await db.user.deleteMany({ where: { id: { in: ids } } });
  const products = await db.product.deleteMany({
    where: { slug: { startsWith: E2E_PRODUCT_PREFIX } },
  });
  return {
    reviews: reviews.count,
    summaries: summaries.count,
    subscriptions: subscriptions.count,
    priceAlerts: alerts.count,
    tickets: tickets.count,
    coupons: coupons.count,
    orders: orders.count,
    users: removedUsers.count,
    products: products.count,
  };
}
