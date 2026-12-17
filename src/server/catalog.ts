import { cacheLife, cacheTag } from "next/cache";
import {
  getProductBySlug,
  getProducts,
  type ProductDetail,
  type ProductListItem,
} from "./products";

/**
 * Cached catalogue reads for pages. The plain functions in ./products stay uncached so
 * integration tests and scripts can call them outside Next.js.
 *
 * Why "use cache" + cacheLife("minutes"): the catalogue changes rarely, so one DB read per
 * server instance per minute is plenty (stale 5 min, revalidate 1 min, expire 1 h). Every
 * entry is tagged "products", so admin saves in Phase 5 can call updateTag("products") for
 * read-your-own-writes, or revalidateTag("products", "max") for background refresh.
 *
 * These are never called at build time: callers sit inside <Suspense> after `await io()`
 * (or after awaiting route params), so `npm run build` needs no database.
 */
export const PRODUCTS_TAG = "products";

export async function getCatalogProducts(): Promise<ProductListItem[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PRODUCTS_TAG);
  return getProducts();
}

export async function getCatalogProduct(
  slug: string,
): Promise<ProductDetail | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PRODUCTS_TAG, `product:${slug}`);
  return getProductBySlug(slug);
}
