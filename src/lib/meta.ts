/** Search engines show about 155 characters of a meta description. */
export const META_DESCRIPTION_MAX = 155;

/** Collapses whitespace and cuts at a word boundary, adding "…" when shortened. */
export function metaDescription(
  text: string,
  max = META_DESCRIPTION_MAX,
): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}
