import type { ProductTypeValue, RoastLevelValue } from "@/lib/labels";

const PLACEHOLDER_PREFIX = "/products/_placeholder-";

/**
 * The committed generic image for a product without its own (public/products/_placeholder-*.svg,
 * made by `npm run images:generate`): one for tea and one per coffee roast.
 */
export function placeholderImageFor(
  type: ProductTypeValue,
  roastLevel: RoastLevelValue | null,
): string {
  if (type === "TEA") return `${PLACEHOLDER_PREFIX}tea.svg`;
  const roast = (roastLevel ?? "MEDIUM").toLowerCase().replace("_", "-");
  return `${PLACEHOLDER_PREFIX}coffee-${roast}.svg`;
}

export function isPlaceholderImage(url: string): boolean {
  return url.startsWith(PLACEHOLDER_PREFIX);
}

/**
 * The image to store when the admin saves a product:
 * - an https URL typed in the form wins;
 * - otherwise a product's own built-in image (e.g. a seed SVG) is kept;
 * - otherwise (new product, or it had a placeholder) the placeholder for its type and roast,
 *   so a coffee whose roast changes also gets the matching placeholder.
 */
export function resolveProductImage(
  formUrl: string | null,
  current: string | null,
  type: ProductTypeValue,
  roastLevel: RoastLevelValue | null,
): string {
  if (formUrl) return formUrl;
  if (current && current.startsWith("/") && !isPlaceholderImage(current))
    return current;
  return placeholderImageFor(type, roastLevel);
}
