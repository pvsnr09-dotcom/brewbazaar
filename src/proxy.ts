import { NextResponse, type NextRequest } from "next/server";
import { productSlugFromPath } from "@/lib/product-path";
import { createTtlCache } from "@/lib/ttl-cache";
import { isProductVisible } from "@/server/products";

/**
 * Why this exists: with Cache Components the product page streams its static shell first, so a
 * notFound() thrown inside the page keeps HTTP 200 (Next.js only adds a noindex tag). To answer
 * unknown or hidden slugs with a real 404, check the slug here, before rendering starts, as the
 * Next.js docs recommend (loading.js → "Status codes"). It is one indexed lookup per product-page
 * request; link prefetches with Partial Prefetching fetch one App Shell per route, not per link.
 *
 * Phase 2 will extend this proxy (and its matcher) with optimistic auth redirects for /cart,
 * /checkout, /orders, /account and /admin. Those are only a first line: the real authorisation
 * checks stay on the server in each page, action and route handler.
 */
// Matches no route, so Next.js renders app/not-found.tsx with status 404.
const NOT_FOUND_PATH = "/_product-not-found";

// Remember slugs that exist for 30 s, so busy product pages don't cost a DB round trip each
// (the page itself is already served from "use cache"). Only positive answers are cached, so a
// new product is never wrongly 404'd; a product hidden in the last 30 s still reaches the page,
// whose own notFound() then answers (200 + noindex) until this entry expires.
const visibleSlugs = createTtlCache<true>({ ttlMs: 30_000, maxEntries: 1_000 });

export async function proxy(request: NextRequest) {
  const slug = productSlugFromPath(request.nextUrl.pathname);
  if (slug !== null && visibleSlugs.get(slug)) return NextResponse.next();

  let visible: boolean;
  try {
    visible = slug !== null && (await isProductVisible(slug));
  } catch {
    // Fail open: if the database is unreachable, let the page render and handle it.
    return NextResponse.next();
  }
  if (visible && slug !== null) visibleSlugs.set(slug, true);

  return visible
    ? NextResponse.next()
    : NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
}

export const config = {
  // Only product pages: a single segment with no dot. Static files such as
  // /products/<slug>.svg (public/) must not match, or they would be rewritten to the 404 page.
  matcher: "/products/:slug([^/.]+)",
};
