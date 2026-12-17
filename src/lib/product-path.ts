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
