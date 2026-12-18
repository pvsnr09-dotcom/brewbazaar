import { Prisma, type ProductType } from "@prisma/client";
import { db } from "@/lib/db";
import { originCountries } from "@/lib/origin";
import { priceWarnings } from "@/lib/price-rules";
import {
  AI_UNAVAILABLE_MESSAGE,
  checkPriceWithAi,
  similarPrices,
} from "@/server/ai-price-check";
import { unitsInBatches } from "@/server/batches";
import { resolveProductImage } from "@/lib/product-image";
import {
  type ProductFormData,
  type ProductFormField,
  parseProductForm,
} from "@/lib/validation/product";

/**
 * Admin catalogue management (PLAN.md Phase 5). Callers (route handlers, admin pages) check the
 * ADMIN role first; these functions only validate data and write it.
 *
 * - Every save re-validates the form with the same parser the browser used.
 * - Slugs are set once, on create, and can never change afterwards.
 * - originCountries is recomputed from origin on every save (the catalogue's origin filter).
 * - Products are never deleted here; hiding (isActive = false) keeps order history intact.
 * - Callers expire the "products" and product:<slug> cache tags after a successful save.
 */

export type AdminProductRow = {
  id: string;
  slug: string;
  name: string;
  type: ProductType;
  isActive: boolean;
  /** Price and stock for each pack, 100 g first. */
  packs: { sizeGrams: number; pricePaise: number; stock: number }[];
  updatedAt: Date;
};

export type AdminProductFilters = { q?: string; type?: ProductType };

/** Every product, including hidden ones, with stock per pack. Newest edits are not reordered:
 *  the list is sorted by name so the admin finds things where they left them. */
export async function listAdminProducts(
  filters: AdminProductFilters = {},
): Promise<AdminProductRow[]> {
  const q = filters.q?.trim();
  const rows = await db.product.findMany({
    where: {
      ...(filters.type && { type: filters.type }),
      ...(q && {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { slug: { contains: q, mode: "insensitive" } },
          { origin: { contains: q, mode: "insensitive" } },
        ],
      }),
    },
    orderBy: [{ name: "asc" }, { slug: "asc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      type: true,
      isActive: true,
      updatedAt: true,
      variants: {
        orderBy: { sizeGrams: "asc" },
        select: { sizeGrams: true, pricePaise: true, stock: true },
      },
    },
  });
  return rows.map(({ variants, ...row }) => ({
    ...row,
    packs: variants.map((v) => ({ ...v })),
  }));
}

export type AdminProduct = Omit<ProductFormData, "variants" | "slug"> & {
  id: string;
  slug: string;
  isActive: boolean;
  /** The stored image (local path or https URL). */
  storedImageUrl: string;
  packs: {
    sizeGrams: number;
    pricePaise: number;
    minPricePaise: number;
    stock: number;
  }[];
};

/** One product for the edit form (hidden ones too), or null. */
export async function getAdminProduct(
  id: string,
): Promise<AdminProduct | null> {
  if (!isProductId(id)) return null;
  const row = await db.product.findUnique({
    where: { id },
    select: {
      id: true,
      slug: true,
      name: true,
      type: true,
      origin: true,
      description: true,
      tasteNotes: true,
      roastLevel: true,
      imageUrl: true,
      brewWaterMl: true,
      brewTempC: true,
      brewTimeSec: true,
      isActive: true,
      youtubeVideoId: true,
      variants: {
        orderBy: { sizeGrams: "asc" },
        select: {
          sizeGrams: true,
          pricePaise: true,
          minPricePaise: true,
          stock: true,
        },
      },
    },
  });
  if (!row) return null;
  const { variants, imageUrl, tasteNotes, ...rest } = row;
  return {
    ...rest,
    tasteNotes: tasteNotes as ProductFormData["tasteNotes"],
    imageUrl: imageUrl.startsWith("https://") ? imageUrl : null,
    storedImageUrl: imageUrl,
    confirmPrice: false,
    packs: variants.map((v) => ({ ...v })),
  };
}

/** A cuid-shaped id; anything else can't be a product, so it's rejected before any query. */
export function isProductId(value: string): boolean {
  return /^[a-z0-9]{20,40}$/.test(value);
}

export type SaveResult =
  | {
      ok: true;
      id: string;
      slug: string;
      /** The AI price check: "checked", "unavailable" (rules only) or "skipped" (no price change). */
      aiCheck: "checked" | "unavailable" | "skipped";
    }
  | {
      ok: false;
      status: 400;
      error: "invalid_input";
      fieldErrors: Partial<Record<ProductFormField, string>>;
    }
  | { ok: false; status: 404; error: "not_found" }
  | {
      ok: false;
      status: 409;
      error: "slug_taken";
      fieldErrors: { slug: string };
    };

function invalid(
  fieldErrors: Partial<Record<ProductFormField, string>>,
): SaveResult {
  return { ok: false, status: 400, error: "invalid_input", fieldErrors };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

const SLUG_TAKEN: SaveResult = {
  ok: false,
  status: 409,
  error: "slug_taken",
  fieldErrors: {
    slug: "Another product already uses this slug. Change the name or the slug.",
  },
};

/**
 * Price warnings that need the "Confirm" tick (Phase 9.1): 250 g per gram >= 100 g per gram, or
 * a price change of more than 50%. Not ticked → the save is refused with the reasons shown.
 */
async function needsConfirm(
  data: ProductFormData,
  previous: { id?: string; sizeGrams: number; pricePaise: number }[],
): Promise<{
  result: SaveResult | null;
  aiCheck: "checked" | "unavailable" | "skipped";
}> {
  const before = (size: number) =>
    previous.find((v) => v.sizeGrams === size)?.pricePaise ?? null;
  const warnings = priceWarnings({
    price100: data.variants[0].pricePaise,
    price250: data.variants[1].pricePaise,
    previous100: before(100),
    previous250: before(250),
  });

  // Layer 2: an AI second opinion on every pack whose price is new or changed (never blocks
  // on its own; unavailable → rules only).
  const changed = data.variants.filter(
    (v) => before(v.sizeGrams) !== v.pricePaise,
  );
  let aiCheck: "checked" | "unavailable" | "skipped" = "skipped";
  if (changed.length > 0) {
    const checks = await Promise.all(
      changed.map(async (v) =>
        checkPriceWithAi({
          productType: data.type,
          origin: data.origin,
          sizeGrams: v.sizeGrams,
          pricePaise: v.pricePaise,
          minPricePaise: v.minPricePaise,
          similar: await similarPrices(
            data.type,
            v.sizeGrams,
            previous.find((p) => p.sizeGrams === v.sizeGrams)?.id,
          ),
        }),
      ),
    );
    aiCheck = checks.some((c) => c.status === "unavailable")
      ? "unavailable"
      : "checked";
    checks.forEach((c, i) => {
      if (c.status === "checked" && c.suspicious)
        warnings.push(`AI check (${changed[i]!.sizeGrams} g): ${c.reason}`);
    });
    // Shown with any rule warning, so the admin knows the AI didn't weigh in.
    if (aiCheck === "unavailable" && warnings.length > 0)
      warnings.push(`${AI_UNAVAILABLE_MESSAGE}.`);
  }
  if (warnings.length === 0 || data.confirmPrice)
    return { result: null, aiCheck };
  return {
    result: invalid({
      confirmPrice: `${warnings.join(" ")} Tick "Confirm" to save anyway.`,
    }),
    aiCheck,
  };
}

function productColumns(data: ProductFormData, imageUrl: string) {
  return {
    name: data.name,
    type: data.type,
    origin: data.origin,
    originCountries: originCountries(data.origin),
    description: data.description,
    tasteNotes: data.tasteNotes,
    roastLevel: data.roastLevel,
    imageUrl,
    brewWaterMl: data.brewWaterMl,
    brewTempC: data.brewTempC,
    brewTimeSec: data.brewTimeSec,
    youtubeVideoId: data.youtubeVideoId,
  };
}

/** Creates a product with its two packs. New products are visible in the shop at once. */
export async function createProduct(body: unknown): Promise<SaveResult> {
  const parsed = parseProductForm(body, "create");
  if (!parsed.success) return invalid(parsed.fieldErrors);
  const data = parsed.data;
  const slug = data.slug!;

  const existing = await db.product.findUnique({
    where: { slug },
    select: { id: true },
  });
  if (existing) return SLUG_TAKEN;
  const { result: confirm, aiCheck } = await needsConfirm(data, []);
  if (confirm) return confirm;

  try {
    const product = await db.product.create({
      data: {
        slug,
        ...productColumns(
          data,
          resolveProductImage(data.imageUrl, null, data.type, data.roastLevel),
        ),
        isActive: true,
        variants: { create: data.variants.map((v) => ({ ...v })) },
      },
      select: { id: true, slug: true },
    });
    return { ok: true, ...product, aiCheck };
  } catch (error) {
    // Two admins saving the same new slug at once: the unique index decides.
    if (isUniqueViolation(error)) return SLUG_TAKEN;
    throw error;
  }
}

/**
 * Updates a product and both packs' price and stock. The slug can't change: a body carrying a
 * different slug is rejected (400), so a client can't rename a published URL.
 */
export async function updateProduct(
  id: string,
  body: unknown,
): Promise<SaveResult> {
  if (!isProductId(id)) return { ok: false, status: 404, error: "not_found" };
  const current = await db.product.findUnique({
    where: { id },
    select: {
      slug: true,
      imageUrl: true,
      variants: { select: { id: true, sizeGrams: true, pricePaise: true } },
    },
  });
  if (!current) return { ok: false, status: 404, error: "not_found" };

  const sentSlug =
    body && typeof body === "object" && "slug" in body
      ? (body as { slug: unknown }).slug
      : undefined;
  if (sentSlug !== undefined && sentSlug !== null && sentSlug !== current.slug)
    return invalid({
      slug: "The slug can't be changed after a product is created.",
    });

  const parsed = parseProductForm(body, "edit");
  if (!parsed.success) return invalid(parsed.fieldErrors);
  const data = parsed.data;
  const { result: confirm, aiCheck } = await needsConfirm(
    data,
    current.variants,
  );
  if (confirm) return confirm;
  // Total stock can't drop below the units held in expiry batches (Phase 10.1).
  for (const v of data.variants) {
    const variant = current.variants.find((c) => c.sizeGrams === v.sizeGrams);
    if (!variant) continue;
    const inBatches = await unitsInBatches(db, variant.id);
    if (v.stock < inBatches)
      return invalid({
        [`stock${v.sizeGrams}`]: `Stock can't be less than the ${inBatches} units in expiry batches.`,
      });
  }

  await db.$transaction([
    db.product.update({
      where: { id },
      data: productColumns(
        data,
        resolveProductImage(
          data.imageUrl,
          current.imageUrl,
          data.type,
          data.roastLevel,
        ),
      ),
    }),
    ...data.variants.map((v) =>
      db.productVariant.upsert({
        where: {
          productId_sizeGrams: { productId: id, sizeGrams: v.sizeGrams },
        },
        create: { productId: id, ...v },
        update: {
          pricePaise: v.pricePaise,
          minPricePaise: v.minPricePaise,
          stock: v.stock,
        },
      }),
    ),
  ]);
  return { ok: true, id, slug: current.slug, aiCheck };
}

/** Hides (false) or shows (true) a product. Returns its slug, or null if it doesn't exist. */
export async function setProductActive(
  id: string,
  isActive: boolean,
): Promise<string | null> {
  if (!isProductId(id)) return null;
  try {
    const product = await db.product.update({
      where: { id },
      data: { isActive },
      select: { slug: true },
    });
    return product.slug;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    )
      return null;
    throw error;
  }
}
