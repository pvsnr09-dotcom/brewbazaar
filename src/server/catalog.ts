import { cacheLife, cacheTag } from "next/cache";
import type { CatalogFilters } from "@/lib/catalog-params";
import {
  type CatalogPage,
  type FilterOptions,
  getFilterOptions,
  getProductBySlug,
  type ProductDetail,
  searchProducts,
} from "./products";

/**
 * Cached catalogue reads for pages. The plain functions in ./products stay uncached so
 * integration tests and scripts can call them outside Next.js.
 *
 * - "use cache" + cacheLife("minutes"): the catalogue changes rarely (stale 5 min, revalidate
 *   1 min, expire 1 h). The filtered search is cached per normalised filter set: its arguments
 *   are the cache key.
 * - Every entry is tagged "products" (and product pages also `product:<slug>`), so checkout
 *   (Phase 4) and admin saves (Phase 5) can invalidate them.
 * - Price and stock on the product page are NOT read from here (see getProductPacks): they must
 *   be fresh on every request.
 * - Never called at build time: callers sit inside <Suspense> after awaiting request data
 *   (searchParams / params) or `io()`, so `npm run build` needs no database.
 */
export const PRODUCTS_TAG = "products";
export const productTag = (slug: string) => `product:${slug}`;

export async function searchCatalog(
  filters: CatalogFilters,
): Promise<CatalogPage> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PRODUCTS_TAG);
  return searchProducts(filters);
}

export async function getCatalogFilterOptions(): Promise<FilterOptions> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PRODUCTS_TAG);
  return getFilterOptions();
}

export async function getCatalogProduct(
  slug: string,
): Promise<ProductDetail | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PRODUCTS_TAG, productTag(slug));
  return getProductBySlug(slug);
}
