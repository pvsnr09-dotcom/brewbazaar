/** Longest slug we generate; product names longer than this are cut at a word boundary. */
export const MAX_SLUG_LENGTH = 60;

/**
 * Kebab-case slug from a product name: "Nilgiri Frost — Winter Flush!" → "nilgiri-frost-winter-flush".
 * Accents are dropped ("Café" → "cafe"), "&" becomes "and", anything else that isn't a letter or a
 * digit becomes a single hyphen. Returns "" when nothing usable is left (the form then reports it).
 */
export function slugify(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (base.length <= MAX_SLUG_LENGTH) return base;
  const cut = base.slice(0, MAX_SLUG_LENGTH);
  const lastHyphen = cut.lastIndexOf("-");
  return (lastHyphen > 20 ? cut.slice(0, lastHyphen) : cut).replace(/-+$/, "");
}
