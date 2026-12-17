import { z } from "zod";
import { type TasteNote, TASTE_NOTES } from "@/lib/taste-notes";
import type { ProductTypeValue, RoastLevelValue } from "@/lib/labels";

/**
 * Catalogue URL parameters (pure, unit-tested). Every value is validated on its own and bad
 * values are dropped, so a hand-edited URL can never cause an error.
 *
 *   q       search text (name, origin, description, taste notes)
 *   type    TEA | COFFEE
 *   origin  country, repeatable: a product matches if it comes from ANY chosen country
 *   taste   taste note, repeatable: a product must have ALL chosen notes (narrowing by taste)
 *   roast   roast level, repeatable, coffee only (ignored when type=TEA)
 *   page    1-based page number
 */
export const PAGE_SIZE = 48;
const MAX_PAGE = 1000;

export type CatalogFilters = {
  q?: string;
  type?: ProductTypeValue;
  origins: string[];
  tastes: TasteNote[];
  roasts: RoastLevelValue[];
  page: number;
};

export type RawParams = Record<string, string | string[] | undefined>;

const asList = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];
const first = (value: string | string[] | undefined) => asList(value)[0];

const searchText = z
  .string()
  .transform((s) =>
    s
      .normalize("NFKC")
      // Letters, digits, spaces, apostrophes, ampersands and hyphens only: no LIKE wildcards.
      .replace(/[^\p{L}\p{N}\s'&-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60),
  )
  .pipe(z.string().min(1));
const productType = z
  .string()
  .toUpperCase()
  .pipe(z.enum(["TEA", "COFFEE"]));
const country = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(z.string().regex(/^[\p{L}][\p{L} .'-]{1,39}$/u));
const tasteNote = z.string().trim().toLowerCase().pipe(z.enum(TASTE_NOTES));
const roastLevel = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.enum(["LIGHT", "MEDIUM", "MEDIUM_DARK", "DARK"]));
const pageNumber = z.coerce.number().int().min(1).max(MAX_PAGE);

/** Keeps only the valid values, de-duplicated (case-insensitively) and sorted. */
function validValues<T extends string>(
  values: string[],
  schema: z.ZodType<T>,
  max: number,
): T[] {
  const seen = new Map<string, T>();
  for (const value of values) {
    const result = schema.safeParse(value);
    if (result.success && !seen.has(result.data.toLowerCase())) {
      seen.set(result.data.toLowerCase(), result.data);
    }
  }
  return [...seen.values()].sort().slice(0, max);
}

export function parseCatalogParams(raw: RawParams): CatalogFilters {
  const q = searchText.safeParse(first(raw.q) ?? "");
  const type = productType.safeParse(first(raw.type) ?? "");
  const page = pageNumber.safeParse(first(raw.page) ?? "1");
  const filters: CatalogFilters = {
    q: q.success ? q.data : undefined,
    type: type.success ? type.data : undefined,
    origins: validValues(asList(raw.origin), country, 20),
    tastes: validValues(asList(raw.taste), tasteNote, 6),
    roasts: validValues(asList(raw.roast), roastLevel, 4),
    page: page.success ? page.data : 1,
  };
  if (filters.type === "TEA") filters.roasts = []; // roast is a coffee-only filter
  return filters;
}

export function hasActiveFilters(f: CatalogFilters): boolean {
  return Boolean(
    f.q || f.type || f.origins.length || f.tastes.length || f.roasts.length,
  );
}

/** "?q=…&type=…&origin=…" for these filters (defaults omitted), or "" when there are none. */
export function catalogQueryString(f: CatalogFilters): string {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.type) params.set("type", f.type);
  for (const origin of f.origins) params.append("origin", origin);
  for (const taste of f.tastes) params.append("taste", taste);
  for (const roast of f.roasts) params.append("roast", roast);
  if (f.page > 1) params.set("page", String(f.page));
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** The same filters on another page. */
export function withPage(f: CatalogFilters, page: number): CatalogFilters {
  return { ...f, page };
}

export type FilterChip = { key: string; label: string; href: string };

/** One chip per active value; each chip's link removes just that value (and resets the page). */
export function filterChips(
  f: CatalogFilters,
  labels: {
    type: (t: ProductTypeValue) => string;
    roast: (r: RoastLevelValue) => string;
  },
): FilterChip[] {
  const base = { ...f, page: 1 };
  const href = (next: CatalogFilters) => `/products${catalogQueryString(next)}`;
  const chips: FilterChip[] = [];
  if (f.q)
    chips.push({
      key: "q",
      label: `“${f.q}”`,
      href: href({ ...base, q: undefined }),
    });
  if (f.type) {
    chips.push({
      key: "type",
      label: labels.type(f.type),
      href: href({ ...base, type: undefined }),
    });
  }
  for (const origin of f.origins) {
    chips.push({
      key: `origin:${origin}`,
      label: origin,
      href: href({ ...base, origins: f.origins.filter((o) => o !== origin) }),
    });
  }
  for (const taste of f.tastes) {
    chips.push({
      key: `taste:${taste}`,
      label: taste,
      href: href({ ...base, tastes: f.tastes.filter((t) => t !== taste) }),
    });
  }
  for (const roast of f.roasts) {
    chips.push({
      key: `roast:${roast}`,
      label: labels.roast(roast),
      href: href({ ...base, roasts: f.roasts.filter((r) => r !== roast) }),
    });
  }
  return chips;
}
