import type { ProductType, RoastLevel } from "@prisma/client";
import { db } from "@/lib/db";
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
    },
  });
  if (!row) return null;
  const { description, brewWaterMl, brewTempC, brewTimeSec, ...listRow } = row;
  return {
    ...toListItem(listRow),
    description,
    brewWaterMl,
    brewTempC,
    brewTimeSec,
  };
}

/** Cheap existence check (one indexed lookup) used by the proxy to answer unknown slugs with 404. */
export async function isProductVisible(slug: string): Promise<boolean> {
  const row = await db.product.findFirst({
    where: { slug, ...VISIBLE },
    select: { id: true },
  });
  return row !== null;
}
