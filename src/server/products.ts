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

/** Active products that have at least one pack, sorted by name. */
export async function getProducts(): Promise<ProductListItem[]> {
  const rows = await db.product.findMany({
    where: { isActive: true, variants: { some: {} } },
    orderBy: [{ name: "asc" }, { slug: "asc" }],
    select: {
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
    },
  });

  return rows.map(({ variants, ...product }) => ({
    ...product,
    tasteNotes: [...product.tasteNotes],
    variants: variants.map((v) => ({ ...v })),
    fromPricePaise: lowestPricePaise(variants),
    isSoldOut: isSoldOut(variants),
  }));
}
