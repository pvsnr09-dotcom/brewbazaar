import type { Prisma, ProductType, RoastLevel } from "@prisma/client";
import { type CatalogFilters, PAGE_SIZE } from "@/lib/catalog-params";
import { db } from "@/lib/db";
import { markdownsFor } from "@/server/batches";
import { type TasteNote, TASTE_NOTES } from "@/lib/taste-notes";
import { isSoldOut, lowestPricePaise } from "@/lib/variants";

export type ProductListVariant = {
  id: string;
  sizeGrams: number;
  pricePaise: number;
  stock: number;
};

/** Plain, serialisable product summary for the catalogue (no Prisma objects leak out). */
export type ProductListItem = {
  id: string;
  slug: string;
  name: string;
  type: ProductType;
  origin: string;
  tasteNotes: string[];
  roastLevel: RoastLevel | null;
  imageUrl: string;
  /** Sorted 100 g, then 250 g. */
  variants: ProductListVariant[];
  /** Lowest price among the variants. */
  fromPricePaise: number;
  /** True when every variant is at stock 0. */
  isSoldOut: boolean;
};

/** Product page data: the list fields plus description and brew guide. */
export type ProductDetail = ProductListItem & {
  description: string;
  brewWaterMl: number;
  brewTempC: number;
  brewTimeSec: number;
  /** 11-character YouTube ID for "Watch how it's brewed", or null. */
  youtubeVideoId: string | null;
};

/** A product is shown in the shop only when it is active and has at least one pack. */
const VISIBLE = { isActive: true, variants: { some: {} } } as const;

const LIST_SELECT = {
  id: true,
  slug: true,
  name: true,
  type: true,
  origin: true,
  tasteNotes: true,
  roastLevel: true,
  imageUrl: true,
  variants: {
    select: { id: true, sizeGrams: true, pricePaise: true, stock: true },
    orderBy: { sizeGrams: "asc" },
  },
} as const;

type ListRow = Omit<ProductListItem, "fromPricePaise" | "isSoldOut">;

function toListItem({ variants, ...product }: ListRow): ProductListItem {
  return {
    ...product,
    tasteNotes: [...product.tasteNotes],
    variants: variants.map((v) => ({ ...v })),
    fromPricePaise: lowestPricePaise(variants),
    isSoldOut: isSoldOut(variants),
  };
}

/** Active products that have at least one pack, sorted by name. */
export async function getProducts(): Promise<ProductListItem[]> {
  const rows = await db.product.findMany({
    where: VISIBLE,
    orderBy: [{ name: "asc" }, { slug: "asc" }],
    select: LIST_SELECT,
  });
  return rows.map(toListItem);
}

/** One visible product by slug, or null if it doesn't exist or is hidden. */
export async function getProductBySlug(
  slug: string,
): Promise<ProductDetail | null> {
  const row = await db.product.findFirst({
    where: { slug, ...VISIBLE },
    select: {
      ...LIST_SELECT,
      description: true,
      brewWaterMl: true,
      brewTempC: true,
      brewTimeSec: true,
      youtubeVideoId: true,
    },
  });
  if (!row) return null;
  const {
    description,
    brewWaterMl,
    brewTempC,
    brewTimeSec,
    youtubeVideoId,
    ...listRow
  } = row;
  return {
    ...toListItem(listRow),
    description,
    brewWaterMl,
    brewTempC,
    brewTimeSec,
    youtubeVideoId,
  };
}

/**
 * Prisma filter for the catalogue. Search terms must ALL match (each in the name, origin,
 * description or a taste note); origin countries match ANY; taste notes must ALL be present.
 */
export function buildCatalogWhere(
  filters: CatalogFilters,
): Prisma.ProductWhereInput {
  const terms = (filters.q ?? "")
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .slice(0, 5);
  return {
    ...VISIBLE,
    ...(filters.type && { type: filters.type }),
    ...(filters.origins.length > 0 && {
      originCountries: { hasSome: filters.origins },
    }),
    ...(filters.tastes.length > 0 && {
      tasteNotes: { hasEvery: filters.tastes },
    }),
    ...(filters.roasts.length > 0 && { roastLevel: { in: filters.roasts } }),
    ...(terms.length > 0 && {
      AND: terms.map((term) => {
        const notes = TASTE_NOTES.filter((note) => note.includes(term));
        return {
          OR: [
            { name: { contains: term, mode: "insensitive" as const } },
            { origin: { contains: term, mode: "insensitive" as const } },
            { description: { contains: term, mode: "insensitive" as const } },
            ...(notes.length > 0 ? [{ tasteNotes: { hasSome: notes } }] : []),
          ],
        };
      }),
    }),
  };
}

export type CatalogPage = {
  items: ProductListItem[];
  total: number;
  page: number;
  pageCount: number;
};

/** One page of matching visible products, sorted by name, plus the total match count. */
export async function searchProducts(
  filters: CatalogFilters,
): Promise<CatalogPage> {
  const where = buildCatalogWhere(filters);
  const [rows, total] = await Promise.all([
    db.product.findMany({
      where,
      orderBy: [{ name: "asc" }, { slug: "asc" }],
      select: LIST_SELECT,
      skip: (filters.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.product.count({ where }),
  ]);
  return {
    items: rows.map(toListItem),
    total,
    page: filters.page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export type FilterOptions = { countries: string[]; tastes: TasteNote[] };

/** Countries and taste notes that visible products actually have (drives the filter form). */
export async function getFilterOptions(): Promise<FilterOptions> {
  const rows = await db.product.findMany({
    where: VISIBLE,
    select: { originCountries: true, tasteNotes: true },
  });
  const countries = new Set(rows.flatMap((r) => r.originCountries));
  const notes = new Set(rows.flatMap((r) => r.tasteNotes));
  return {
    countries: [...countries].sort((a, b) => a.localeCompare(b)),
    tastes: TASTE_NOTES.filter((note) => notes.has(note)),
  };
}

export type ProductPack = {
  id: string;
  sizeGrams: number;
  /** What the pack costs today: the list price, or the expiry markdown price. */
  pricePaise: number;
  /** Sellable units: excludes units in expired batches waiting to be written off. */
  stock: number;
  /** Set only when marked down ("Best before soon"). */
  markdown?: { listPricePaise: number; percent: number; bestBefore: string };
};

/**
 * Current price and stock of a visible product's packs. Deliberately NOT cached: money and
 * stock must be right on every request, even right after a purchase on another server instance.
 */
export async function getProductPacks(
  slug: string,
  now: Date = new Date(),
): Promise<ProductPack[] | null> {
  const row = await db.product.findFirst({
    where: { slug, ...VISIBLE },
    select: {
      variants: {
        select: {
          id: true,
          sizeGrams: true,
          pricePaise: true,
          stock: true,
          batches: {
            where: { expiresAt: { lte: now }, quantity: { gt: 0 } },
            select: { quantity: true },
          },
        },
        orderBy: { sizeGrams: "asc" },
      },
    },
  });
  if (!row) return null;
  // Computed per request (never cached), so a markdown starts and ends on the right day.
  const markdowns = await markdownsFor(
    db,
    row.variants.map((v) => v.id),
    now,
  );
  return row.variants.map(({ batches, ...v }) => {
    const expired = batches.reduce((s, b) => s + b.quantity, 0);
    const m = markdowns.get(v.id);
    return {
      ...v,
      stock: Math.max(0, v.stock - expired),
      ...(m && {
        pricePaise: m.unitPricePaise,
        markdown: {
          listPricePaise: v.pricePaise,
          percent: m.percent,
          bestBefore: m.expiresAt.toISOString(),
        },
      }),
    };
  });
}

/** Cheap existence check (one indexed lookup) used by the proxy to answer unknown slugs with 404. */
export async function isProductVisible(slug: string): Promise<boolean> {
  const row = await db.product.findFirst({
    where: { slug, ...VISIBLE },
    select: { id: true },
  });
  return row !== null;
}
