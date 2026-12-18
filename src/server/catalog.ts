import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import type { CatalogFilters } from "@/lib/catalog-params";
import {
  type CatalogPage,
  type FilterOptions,
  getFilterOptions,
  getProductBySlug,
  type ProductDetail,
  searchProducts,
} from "./products";
import { getProductReviews, type ProductReviews } from "./reviews";

/**
 * Cached catalogue reads for pages. The plain functions in ./products stay uncached so
 * integration tests and scripts can call them outside Next.js.
 *
 * - "use cache" with a short profile (CATALOG_LIFE: revalidate after 1 s, never older than 4 s).
 *   The filtered search is cached per normalised filter set: its arguments are the cache key.
 *   Why so short: on Vercel the default cache lives in each instance's memory, and
 *   revalidateTag() only reaches the instance that runs it (Next.js docs, cacheHandlers →
 *   "Distributed Tag Coordination"). A 4 s ceiling means every instance shows a checkout's
 *   "Sold out" or an admin save within seconds, while bursts of traffic (and the benchmarks)
 *   are still served from memory. A shared remote cache isn't worth it here: the database is in
 *   the same region and filter keys are mostly unique (docs, "use cache: remote").
 * - Every entry is tagged "products" (and product pages also `product:<slug>`). Checkout and
 *   admin saves expire those tags immediately on the instance that handles them.
 * - Price and stock on the product page are NOT read from here (see getProductPacks): they must
 *   be fresh on every request.
 * - Never called at build time: callers sit inside <Suspense> after awaiting request data
 *   (searchParams / params) or `io()`, so `npm run build` needs no database.
 */
export const PRODUCTS_TAG = "products";
export const productTag = (slug: string) => `product:${slug}`;

/** stale ≥ 30 s keeps prefetched links usable; expire < 5 min keeps it out of the build. */
const CATALOG_LIFE = { stale: 30, revalidate: 1, expire: 4 };

/**
 * Expires the catalogue caches after stock or product data changed (checkout, admin saves).
 * Route handlers and server actions only: Next.js throws if this runs outside a request.
 */
export function expireProductCaches(slugs: readonly string[]): void {
  revalidateTag(PRODUCTS_TAG, { expire: 0 });
  for (const slug of new Set(slugs))
    revalidateTag(productTag(slug), { expire: 0 });
}

export async function searchCatalog(
  filters: CatalogFilters,
): Promise<CatalogPage> {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag(PRODUCTS_TAG);
  return searchProducts(filters);
}

export async function getCatalogFilterOptions(): Promise<FilterOptions> {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag(PRODUCTS_TAG);
  return getFilterOptions();
}

export async function getCatalogProduct(
  slug: string,
): Promise<ProductDetail | null> {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag(PRODUCTS_TAG, productTag(slug));
  return getProductBySlug(slug);
}

/** Reviews, average rating and the AI summary; expired with the product tag when a review is
 *  saved or a summary is regenerated. */
export async function getCatalogReviews(
  slug: string,
): Promise<ProductReviews | null> {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag(PRODUCTS_TAG, productTag(slug));
  return getProductReviews(slug);
}
