import { NextResponse, type NextRequest } from "next/server";
import { isProductVisible } from "@/server/products";

/**
 * Why this exists: with Cache Components the product page streams its static shell first, so a
 * notFound() thrown inside the page keeps HTTP 200 (Next.js only adds a noindex tag). To answer
 * unknown or hidden slugs with a real 404, check the slug here, before rendering starts, as the
 * Next.js docs recommend (loading.js → "Status codes"). It is one indexed lookup per product-page
 * request; link prefetches with Partial Prefetching fetch one App Shell per route, not per link.
 */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Matches no route, so Next.js renders app/not-found.tsx with status 404.
const NOT_FOUND_PATH = "/_product-not-found";

export async function proxy(request: NextRequest) {
  const slug = request.nextUrl.pathname.split("/")[2] ?? "";

  let visible: boolean;
  try {
    visible = SLUG_PATTERN.test(slug) && (await isProductVisible(slug));
  } catch {
    // Database unreachable: let the page render and handle it rather than failing here.
    return NextResponse.next();
  }

  return visible
    ? NextResponse.next()
    : NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
}

export const config = {
  // Only product pages: a single segment with no dot. Static files such as
  // /products/<slug>.svg (public/) must not match, or they would be rewritten to the 404 page.
  matcher: "/products/:slug([^/.]+)",
};
