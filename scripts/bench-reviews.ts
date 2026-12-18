/**
 * Review benchmark (PLAN.md 7c gate: the page is never blocked by summary generation).
 *
 *   npm run bench:reviews -- <base-url> [--window 12]
 *
 * Creates an e2e-bench- tea with 3 buyers (bench+…@example.com, PAID orders) and 2 reviews in
 * the database the site uses (localhost → DATABASE_URL_TEST, anything else → DATABASE_URL),
 * posts the 3rd review through POST /api/products/<slug>/reviews (which schedules the AI summary
 * with after()), then loads the product page one request at a time for `--window` seconds while
 * the summary is being generated. Reports the save time, page latency (p50/p95/max) during the
 * window and when the "Customers say" box first appeared. Everything it created is deleted at the
 * end. Session tokens are never printed.
 *
 * For a local run that shows a slow model, start the server with AI_PROVIDER=stub and
 * AI_STUB_DELAY_MS=8000.
 */
import { randomUUID } from "node:crypto";
import { percentile } from "./lib/bench-args";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}

type Db = (typeof import("../src/lib/db"))["db"];

const isLocal = (base: string) =>
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base);

async function connect(base: string): Promise<Db> {
  if (isLocal(base)) {
    const testUrl = process.env.DATABASE_URL_TEST;
    if (!testUrl) throw new Error("DATABASE_URL_TEST is not set.");
    process.env.DATABASE_URL = testUrl;
    process.env.DIRECT_URL = testUrl;
  }
  const { db } = await import("../src/lib/db");
  if (isLocal(base)) {
    const { assertTestDatabase } = await import("../tests/support/test-db");
    await assertTestDatabase(db);
  }
  return db;
}

async function main() {
  const args = process.argv.slice(2);
  const base = args.find((a) => /^https?:\/\//.test(a))?.replace(/\/$/, "");
  if (!base)
    throw new Error("Usage: npm run bench:reviews -- <base-url> [--window 12]");
  const windowIndex = args.indexOf("--window");
  const windowSec =
    windowIndex === -1 ? 12 : Number(args[windowIndex + 1] ?? "12");

  const db = await connect(base);
  const { createSession, SESSION_COOKIE } =
    await import("../src/server/auth/session");
  const stamp = `${Date.now()}-${randomUUID().slice(0, 6)}`;
  const slug = `e2e-bench-${stamp}-reviews`;
  const name = `Bench Reviewed Tea ${stamp}`;
  const userIds: string[] = [];

  try {
    const product = await db.product.create({
      data: {
        slug,
        name,
        type: "TEA",
        origin: "India, Bench Estate",
        originCountries: ["India"],
        description: "Benchmark product, created and deleted by a script.",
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
        variants: { where: { sizeGrams: 100 }, select: { id: true } },
      },
    });
    const bodies = [
      "Fragrant and bright with a long floral finish. Lovely in the morning.",
      "Fruity and smooth, a little light for me but very pleasant overall.",
      "Pleasant and floral, though it fades quickly. Good value for money.",
    ];
    const tokens: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const user = await db.user.create({
        data: {
          email: `bench+${stamp}-r${i}@example.com`,
          passwordHash: "not-used",
          name: `Bench${i}`,
        },
        select: { id: true },
      });
      userIds.push(user.id);
      tokens.push((await createSession(user.id)).token);
      await db.order.create({
        data: {
          userId: user.id,
          status: "PAID",
          totalPaise: 29900,
          fullName: "Bench Buyer",
          phone: "9876543210",
          line1: "1 Bench Street",
          city: "Bengaluru",
          state: "Karnataka",
          pincode: "560001",
          paymentRef: "mock_ok_bench",
          idempotencyKey: randomUUID(),
          items: {
            create: [
              {
                variantId: product.variants[0]!.id,
                productName: name,
                sizeGrams: 100,
                grind: null,
                unitPricePaise: 29900,
                quantity: 1,
              },
            ],
          },
        },
      });
      if (i < 2)
        await db.review.create({
          data: {
            userId: user.id,
            productId: product.id,
            rating: 5 - i,
            body: bodies[i]!,
          },
        });
    }

    const health = (await (await fetch(`${base}/api/health`)).json()) as {
      ai?: string;
    };
    // Warm the page before measuring.
    for (let i = 0; i < 2; i += 1)
      await (await fetch(`${base}/products/${slug}`)).text();

    const saveStart = performance.now();
    const saved = await fetch(`${base}/api/products/${slug}/reviews`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `${SESSION_COOKIE}=${tokens[2]}`,
      },
      body: JSON.stringify({ rating: 3, body: bodies[2] }),
    });
    const saveMs = performance.now() - saveStart;
    if (saved.status !== 201)
      throw new Error(`Saving the review returned ${saved.status}.`);

    const times: number[] = [];
    let summaryAtMs: number | null = null;
    let countAtMs: number | null = null;
    const windowStart = performance.now();
    while (performance.now() - windowStart < windowSec * 1000) {
      const start = performance.now();
      const html = await (await fetch(`${base}/products/${slug}`)).text();
      times.push(performance.now() - start);
      if (countAtMs === null && html.includes(">3 reviews<"))
        countAtMs = performance.now() - windowStart;
      if (summaryAtMs === null && html.includes('data-testid="review-summary"'))
        summaryAtMs = performance.now() - windowStart;
    }
    const sorted = [...times].sort((a, b) => a - b);
    const stored = await db.reviewSummary.findUnique({
      where: { productId: product.id },
      select: { reviewCount: true, status: true },
    });

    console.log(`AI mode on the site: ${health.ai ?? "unknown"}`);
    console.log(`Save (POST review): ${saveMs.toFixed(0)} ms`);
    console.log(
      `Product page during generation: ${times.length} requests, p50 ${percentile(sorted, 50).toFixed(0)} ms, ` +
        `p95 ${percentile(sorted, 95).toFixed(0)} ms, max ${sorted.at(-1)!.toFixed(0)} ms`,
    );
    console.log(
      countAtMs === null
        ? "Review count: still not updated at the end of the window."
        : `Review count "3 reviews" first shown ${(countAtMs / 1000).toFixed(1)} s after the save.`,
    );
    console.log(
      summaryAtMs === null
        ? "Summary: not shown during the window."
        : `Summary first shown ${(summaryAtMs / 1000).toFixed(1)} s after the save.`,
    );
    console.log(
      `Stored summary: ${stored ? `${stored.status}, from ${stored.reviewCount} reviews` : "none"}`,
    );
  } finally {
    await db.review.deleteMany({ where: { product: { slug } } });
    await db.order.deleteMany({ where: { userId: { in: userIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.product.deleteMany({ where: { slug } });
    const left = await db.product.count({ where: { slug } });
    console.log(`Cleanup: bench product left ${left}, users removed.`);
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "bench failed");
  process.exitCode = 1;
});
