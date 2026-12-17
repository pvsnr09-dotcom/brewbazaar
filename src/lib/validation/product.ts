import { z } from "zod";
import { TASTE_NOTES } from "@/lib/taste-notes";

// Shared by the seed-data tests and (Phase 5) the admin product form.
// Pure: no Prisma import, so it can also run in the browser.

export const PRODUCT_TYPES = ["TEA", "COFFEE"] as const;
export const ROAST_LEVELS = ["LIGHT", "MEDIUM", "MEDIUM_DARK", "DARK"] as const;
/** The 250 g price must be strictly below this multiple of the 100 g price. */
export const MAX_250G_PRICE_RATIO = 2.5;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isSafeImageUrl(url: string): boolean {
  // A local path ("/products/x.svg") or an https URL. "//host/..." is protocol-relative, so reject it.
  return (
    (url.startsWith("/") && !url.startsWith("//")) || url.startsWith("https://")
  );
}

export const variantSchema = z.object({
  sizeGrams: z.union([z.literal(100), z.literal(250)], {
    error: "Pack size must be 100 g or 250 g",
  }),
  pricePaise: z
    .number()
    .int("Price must be a whole number of paise")
    .positive("Price must be more than 0"),
  stock: z
    .number()
    .int("Stock must be a whole number")
    .min(0, "Stock can't be negative"),
});

const variantsSchema = z.array(variantSchema).superRefine((variants, ctx) => {
  const index100 = variants.findIndex((v) => v.sizeGrams === 100);
  const index250 = variants.findIndex((v) => v.sizeGrams === 250);
  const count = (size: number) =>
    variants.filter((v) => v.sizeGrams === size).length;
  if (variants.length !== 2 || count(100) !== 1 || count(250) !== 1) {
    ctx.addIssue({
      code: "custom",
      message: "Needs exactly one 100 g and one 250 g pack",
    });
    return;
  }
  const price100 = variants[index100]!.pricePaise;
  const price250 = variants[index250]!.pricePaise;
  // Field-level checks report bad prices; only compare two valid prices.
  if (
    !Number.isInteger(price100) ||
    !Number.isInteger(price250) ||
    price100 <= 0
  )
    return;
  if (price250 <= price100) {
    ctx.addIssue({
      code: "custom",
      path: [index250, "pricePaise"],
      message: "The 250 g price must be more than the 100 g price",
    });
  } else if (price250 >= MAX_250G_PRICE_RATIO * price100) {
    ctx.addIssue({
      code: "custom",
      path: [index250, "pricePaise"],
      message: `The 250 g price must be less than ${MAX_250G_PRICE_RATIO}× the 100 g price`,
    });
  }
});

export const productSchema = z
  .object({
    slug: z
      .string()
      .regex(
        SLUG_PATTERN,
        "Slug must be kebab-case: lowercase letters, digits and single hyphens",
      ),
    name: z.string().trim().min(1, "Name is required"),
    type: z.enum(PRODUCT_TYPES),
    origin: z.string().trim().min(1, "Origin is required"),
    description: z.string().trim().min(1, "Description is required"),
    tasteNotes: z
      .array(z.enum(TASTE_NOTES))
      .min(2, "Pick at least 2 taste notes")
      .max(6, "Pick at most 6 taste notes")
      .refine(
        (notes) => new Set(notes).size === notes.length,
        "Taste notes must not repeat",
      ),
    roastLevel: z.enum(ROAST_LEVELS).nullable(),
    imageUrl: z
      .string()
      .refine(isSafeImageUrl, "Image URL must start with / or https://"),
    brewWaterMl: z.number().int().min(50).max(1000),
    brewTempC: z.number().int().min(60).max(100),
    brewTimeSec: z.number().int().min(30).max(600),
    variants: variantsSchema,
  })
  .superRefine((product, ctx) => {
    if (product.type === "TEA" && product.roastLevel !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["roastLevel"],
        message: "Tea has no roast level",
      });
    }
    if (product.type === "COFFEE" && product.roastLevel === null) {
      ctx.addIssue({
        code: "custom",
        path: ["roastLevel"],
        message: "Coffee needs a roast level",
      });
    }
  });

export type ProductInput = z.input<typeof productSchema>;
export type ProductData = z.output<typeof productSchema>;
