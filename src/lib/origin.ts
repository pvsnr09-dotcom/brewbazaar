/**
 * Countries for the origin filter (PLAN.md Phase 3): the text before the first comma, split on
 * "&". "India, Darjeeling" → ["India"]; "India & Brazil" → ["India", "Brazil"].
 * The SQL backfill in the product_origin_countries migration uses the same rule.
 */
export function originCountries(origin: string): string[] {
  const head = origin.split(",")[0] ?? "";
  const countries = head
    .split("&")
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  return [...new Set(countries)];
}
