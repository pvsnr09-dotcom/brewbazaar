import { NextResponse, type NextRequest } from "next/server";
import {
  loginPathFor,
  protectedArea,
  type ProtectedArea,
} from "@/lib/auth-paths";
import {
  isCheckoutPath,
  orderIdFromPath,
  productSlugFromPath,
} from "@/lib/product-path";
import { createTtlCache } from "@/lib/ttl-cache";
import { SESSION_COOKIE, validateSessionToken } from "@/server/auth/session";
import { getCartCount } from "@/server/cart";
import { isOrderOwnedBy } from "@/server/orders";
import { isProductVisible } from "@/server/products";

/**
 * Runs before rendering, so it can answer with real status codes. With Cache Components a page
 * streams its static shell first, and a notFound()/redirect() thrown inside the page keeps HTTP
 * 200 (Next.js docs, loading.js → "Status codes"). Two jobs:
 *
 * 1. Product pages: unknown or hidden slugs get a real 404 (one indexed lookup; known slugs
 *    are remembered for 4 s, the same ceiling as the catalogue cache).
 * 2. Protected areas (optimistic checks, as the Next.js auth guide recommends):
 *    - /cart, /checkout, /orders, /account: no session cookie → 307 to /login?next=…
 *      (cookie presence only, no DB).
 *    - /orders/<id>: an order that isn't the user's own (or doesn't exist) → real 404. Both
 *      cases look the same, so order ids can't be probed.
 *    - /checkout with an empty cart → 307 to /cart?notice=empty-cart.
 *    - /admin: no cookie → login; a valid session that isn't ADMIN → real 404. This one does a DB
 *      lookup, but /admin is low-traffic and only admins see links to it.
 *    These are only the first line: every protected page, route handler and (later) server
 *    action checks the session and role again on the server.
 */
// Matches no route, so Next.js renders app/not-found.tsx with status 404.
const NOT_FOUND_PATH = "/_not-found-rewrite";

// Remember slugs that exist for 4 s, so busy product pages don't cost a DB round trip each.
// Only positive answers are cached, so a new product is never wrongly 404'd; a product hidden
// in the last 4 s still reaches the page, whose own notFound() then answers (200 + noindex)
// until this entry expires.
const visibleSlugs = createTtlCache<true>({ ttlMs: 4_000, maxEntries: 1_000 });

function notFound(request: NextRequest) {
  return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
}

function toLogin(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  return NextResponse.redirect(
    new URL(loginPathFor(`${pathname}${search}`), request.url),
  );
}

async function guardProtected(request: NextRequest, area: ProtectedArea) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return toLogin(request);

  const { pathname } = request.nextUrl;
  const orderId = area === "user" ? orderIdFromPath(pathname) : null;
  const checkout = area === "user" && isCheckoutPath(pathname);
  // Other user pages only need the cookie here; the page checks the session itself.
  if (area === "user" && orderId === null && !checkout)
    return NextResponse.next();

  try {
    const user = await validateSessionToken(token);
    if (!user) return toLogin(request);
    if (area === "admin")
      return user.role === "ADMIN" ? NextResponse.next() : notFound(request);
    if (orderId !== null)
      return (await isOrderOwnedBy(user.id, orderId))
        ? NextResponse.next()
        : notFound(request);
    return (await getCartCount(user.id)) > 0
      ? NextResponse.next()
      : NextResponse.redirect(new URL("/cart?notice=empty-cart", request.url));
  } catch {
    // Fail open: every page repeats its checks on the server.
    return NextResponse.next();
  }
}

async function guardProductPage(request: NextRequest) {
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
  return visible ? NextResponse.next() : notFound(request);
}

export async function proxy(request: NextRequest) {
  const area = protectedArea(request.nextUrl.pathname);
  return area ? guardProtected(request, area) : guardProductPage(request);
}

export const config = {
  matcher: [
    // Product pages: a single segment with no dot. Static files such as /products/<slug>.svg
    // (public/) must not match, or they would be rewritten to the 404 page.
    "/products/:slug([^/.]+)",
    // Protected areas (each also matches its sub-paths).
    "/cart/:path*",
    "/checkout/:path*",
    "/orders/:path*",
    "/account/:path*",
    "/subscribe/:path*",
    "/admin/:path*",
  ],
};
