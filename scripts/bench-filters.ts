/**
 * Phase 3 gate helper: 1,000 synthetic products in the TEST database (slug prefix "bench-").
 *
 *   npm run bench:filters -- seed    insert 1,000 products (2 packs each)
 *   npm run bench:filters -- query   p50/p95 of the UNCACHED catalogue search over 60 filter sets
 *   npm run bench:filters -- clean   delete every bench- product (packs cascade)
 *
 * Refuses to run unless connected to brewbazaar_test.
 */
import type { ProductType, RoastLevel } from "@prisma/client";
import { parseCatalogParams, type RawParams } from "../src/lib/catalog-params";
import { originCountries } from "../src/lib/origin";
import { TASTE_NOTES } from "../src/lib/taste-notes";
import { percentile } from "./lib/bench-args";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on variables already set in the shell.
}
const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) throw new Error("DATABASE_URL_TEST is not set.");
process.env.DATABASE_URL = testUrl;
process.env.DIRECT_URL = testUrl;

const COUNT = 1000;
const ORIGINS = [
  "India, Darjeeling",
  "India, Assam",
  "India, Nilgiris",
  "India, Coorg",
  "India, Chikmagalur",
  "Sri Lanka, Uva",
  "China, Fujian",
  "China, Yunnan",
  "Japan, Shizuoka",
  "Kenya, Nyeri",
  "Ethiopia, Guji",
  "Colombia, Nariño",
  "Brazil, Minas Gerais",
  "Guatemala, Huehuetenango",
  "Indonesia, Java",
  "Costa Rica, West Valley",
  "Vietnam, Lam Dong",
  "India & Brazil",
];
const ROASTS: RoastLevel[] = ["LIGHT", "MEDIUM", "MEDIUM_DARK", "DARK"];
const WORDS = [
  "Estate",
  "Reserve",
  "Garden",
  "Highland",
  "Valley",
  "Select",
  "Classic",
  "Single",
  "Origin",
  "Harvest",
];

// Deterministic pseudo-random numbers, so every seed run builds the same catalogue.
let state = 42;
const rand = () =>
  (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]!;

async function seed(db: Db) {
  const existing = await db.product.count({
    where: { slug: { startsWith: "bench-" } },
  });
  if (existing > 0)
    throw new Error(
      `${existing} bench- products already exist; run "clean" first.`,
    );
  const products = [];
  const variants = [];
  for (let i = 1; i <= COUNT; i++) {
    const type: ProductType = rand() < 0.5 ? "TEA" : "COFFEE";
    const origin = pick(ORIGINS);
    const notes = [
      ...new Set([
        pick(TASTE_NOTES),
        pick(TASTE_NOTES),
        pick(TASTE_NOTES),
        pick(TASTE_NOTES),
      ]),
    ].slice(0, 4);
    if (notes.length < 2)
      notes.push(notes[0] === "floral" ? "honey" : "floral");
    const id = `benchprod${String(i).padStart(4, "0")}`;
    const name = `${origin.split(",")[0]} ${pick(WORDS)} ${type === "TEA" ? "Tea" : "Coffee"} ${i}`;
    products.push({
      id,
      slug: `bench-${String(i).padStart(4, "0")}`,
      name,
      type,
      origin,
      originCountries: originCountries(origin),
      description: `Synthetic benchmark ${type.toLowerCase()} from ${origin}: ${notes.join(", ")}.`,
      tasteNotes: notes,
      roastLevel: type === "COFFEE" ? pick(ROASTS) : null,
      imageUrl:
        type === "TEA" ? "/products/assam-ctc.svg" : "/products/coorg.svg",
      brewWaterMl: 200,
      brewTempC: type === "TEA" ? 90 : 93,
      brewTimeSec: 180,
    });
    const price = 19900 + Math.floor(rand() * 70) * 1000;
    variants.push(
      {
        productId: id,
        sizeGrams: 100,
        pricePaise: price,
        minPricePaise: Math.ceil(price / 2),
        stock: Math.floor(rand() * 60),
      },
      {
        productId: id,
        sizeGrams: 250,
        pricePaise: Math.round(price * 2.2),
        minPricePaise: Math.ceil(Math.round(price * 2.2) / 2),
        stock: Math.floor(rand() * 60),
      },
    );
  }
  const started = performance.now();
  await db.product.createMany({ data: products });
  await db.productVariant.createMany({ data: variants });
  console.log(
    `Inserted ${COUNT} bench- products and ${variants.length} packs in ${((performance.now() - started) / 1000).toFixed(1)} s.`,
  );
}

const SAMPLE_FILTERS: RawParams[] = [
  {},
  { type: "COFFEE" },
  { type: "TEA" },
  { origin: "India" },
  { origin: ["Kenya", "Ethiopia"] },
  { taste: "floral" },
  { taste: ["chocolatey", "nutty"] },
  { roast: "DARK" },
  { roast: ["LIGHT", "MEDIUM"] },
  { q: "darjeeling" },
  { q: "highland" },
  { q: "choc" },
  { type: "COFFEE", origin: "Brazil", roast: "MEDIUM" },
  { type: "TEA", taste: ["floral", "honey"] },
  { origin: "India", taste: "spicy", page: "2" },
  { q: "estate tea" },
];

async function query(db: Db) {
  const { searchProducts } = await import("../src/server/products");
  const total = await db.product.count();
  const times: number[] = [];
  for (let round = 0; round < 60; round++) {
    const filters = parseCatalogParams(
      SAMPLE_FILTERS[round % SAMPLE_FILTERS.length]!,
    );
    const started = performance.now();
    await searchProducts(filters);
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  console.log(
    `Uncached searchProducts over ${times.length} filter sets (${total} products in the DB): ` +
      `p50 ${percentile(times, 50).toFixed(0)} ms, p95 ${percentile(times, 95).toFixed(0)} ms, max ${times.at(-1)!.toFixed(0)} ms`,
  );
}

async function clean(db: Db) {
  const { count } = await db.product.deleteMany({
    where: { slug: { startsWith: "bench-" } },
  });
  console.log(`Deleted ${count} bench- products (their packs cascade).`);
}

type Db = (typeof import("../src/lib/db"))["db"];

async function main() {
  const command = process.argv[2];
  const { db } = await import("../src/lib/db");
  try {
    const [row] = await db.$queryRaw<
      { current_database: string }[]
    >`SELECT current_database()`;
    if (row?.current_database !== "brewbazaar_test") {
      throw new Error(
        `Refusing to run: connected to "${row?.current_database}", expected "brewbazaar_test".`,
      );
    }
    if (command === "seed") await seed(db);
    else if (command === "query") await query(db);
    else if (command === "clean") await clean(db);
    else
      throw new Error("Usage: npm run bench:filters -- seed | query | clean");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
