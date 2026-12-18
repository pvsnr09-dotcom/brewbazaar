/** Same rule as the product schema: lowercase letters, digits and single hyphens. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Returns the product slug for a product-page path such as "/products/assam-ctc",
 * or null when the path can't be a product page:
 * - not exactly /products/<one segment> (nested paths, /products itself),
 * - a dotted segment, i.e. a static file such as /products/assam-ctc.svg,
 * - a segment that isn't a valid slug (uppercase, spaces, encoded characters, ...).
 * A trailing slash is ignored.
 */
export function productSlugFromPath(pathname: string): string | null {
  const segments = pathname.replace(/\/+$/, "").split("/");
  if (segments.length !== 3 || segments[0] !== "" || segments[1] !== "products")
    return null;
  const slug = segments[2] ?? "";
  return SLUG_PATTERN.test(slug) ? slug : null;
}

/**
 * Returns the order id segment for an order-detail path such as "/orders/clx…", or null for
 * anything else (/orders itself, nested paths). The segment isn't validated here: the proxy's
 * ownership check treats any id that isn't the user's own order as not found.
 */
export function orderIdFromPath(pathname: string): string | null {
  const segments = pathname.replace(/\/+$/, "").split("/");
  if (segments.length !== 3 || segments[0] !== "" || segments[1] !== "orders")
    return null;
  return segments[2] || null;
}

/** True for the checkout page itself ("/checkout", with or without a trailing slash). */
export function isCheckoutPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, "") === "/checkout";
}
