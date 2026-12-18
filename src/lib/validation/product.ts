import { z } from "zod";
import { RUPEES_PATTERN, rupeesToPaise } from "@/lib/money";
import { MAX_SLUG_LENGTH } from "@/lib/slug";
import { defaultMinPricePaise } from "@/lib/price-rules";
import { TASTE_NOTES } from "@/lib/taste-notes";
import { parseYoutubeId } from "@/lib/youtube";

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

// ---------------------------------------------------------------------------------------------
// Admin product form (Phase 5). The same function validates in the browser (before sending) and
// on the server (route handlers), so both give identical messages. Prices are typed in rupees
// and converted to integer paise here, without floating-point maths.
// ---------------------------------------------------------------------------------------------

export const MAX_STOCK = 100_000;

/** Fields of the admin form; error messages are keyed by these names. */
export type ProductFormField =
  | "name"
  | "slug"
  | "type"
  | "origin"
  | "description"
  | "tasteNotes"
  | "roastLevel"
  | "imageUrl"
  | "brewWaterMl"
  | "brewTempC"
  | "brewTimeSec"
  | "price100"
  | "stock100"
  | "price250"
  | "stock250"
  | "min100"
  | "min250"
  | "youtubeUrl"
  | "confirmPrice";

/** "" and whitespace become undefined, so "required" messages show instead of type errors. */
const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

function wholeNumber(label: string, min: number, max: number, unit = "") {
  const range = `${min}–${max}${unit}`;
  return z.preprocess(
    (value) => {
      const v = blankToUndefined(value);
      return typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : v;
    },
    z
      .number({ error: `Enter the ${label} (${range})` })
      .int(`Enter a whole number for the ${label}`)
      .min(min, `The ${label} must be ${range}`)
      .max(max, `The ${label} must be ${range}`),
  );
}

function rupeePrice(pack: string) {
  return z.preprocess(
    (value) => (typeof value === "number" ? String(value) : value),
    z
      .string({ error: `Enter the ${pack} price in rupees` })
      .trim()
      .min(1, `Enter the ${pack} price in rupees`)
      .regex(
        RUPEES_PATTERN,
        `Enter the ${pack} price in rupees, e.g. 349 or 349.50`,
      )
      .transform((rupees) => rupeesToPaise(rupees) ?? 0)
      .refine((paise) => paise > 0, `The ${pack} price must be more than ₹0`),
  );
}

/** Optional rupee field: blank → null (the server then uses the default floor). */
function optionalRupeePrice(label: string) {
  return z.preprocess(
    (value) => {
      const v = typeof value === "number" ? String(value) : value;
      return blankToUndefined(v) ?? null;
    },
    z
      .string({ error: `Enter the ${label} in rupees` })
      .trim()
      .regex(RUPEES_PATTERN, `Enter the ${label} in rupees, e.g. 199`)
      .transform((rupees) => rupeesToPaise(rupees) ?? 0)
      .refine((paise) => paise > 0, `The ${label} must be more than ₹0`)
      .nullable(),
  );
}

const productFormBase = z.object({
  name: z
    .string({ error: "Name is required" })
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be at most 80 characters"),
  slug: z
    .string()
    .trim()
    .max(MAX_SLUG_LENGTH, `Slug must be at most ${MAX_SLUG_LENGTH} characters`)
    .regex(
      SLUG_PATTERN,
      "Slug must be kebab-case: lowercase letters, digits and single hyphens",
    )
    .optional(),
  type: z.enum(PRODUCT_TYPES, { error: "Choose tea or coffee" }),
  origin: z
    .string({ error: "Origin is required" })
    .trim()
    .min(2, "Origin is required, e.g. India, Darjeeling")
    .max(80, "Origin must be at most 80 characters"),
  description: z
    .string({ error: "Description is required" })
    .trim()
    .min(10, "Description must be at least 10 characters")
    .max(600, "Description must be at most 600 characters"),
  tasteNotes: z
    .array(z.enum(TASTE_NOTES, { error: "Pick taste notes from the list" }), {
      error: "Pick 2 to 6 taste notes",
    })
    .min(2, "Pick at least 2 taste notes")
    .max(6, "Pick at most 6 taste notes")
    .refine(
      (notes) => new Set(notes).size === notes.length,
      "Taste notes must not repeat",
    ),
  roastLevel: z.preprocess(
    (value) => blankToUndefined(value) ?? null,
    z.enum(ROAST_LEVELS, { error: "Choose a roast level" }).nullable(),
  ),
  imageUrl: z.preprocess(
    (value) => blankToUndefined(value) ?? null,
    z
      .string()
      .trim()
      .max(500, "Image URL must be at most 500 characters")
      .refine(isHttpsUrl, "Image URL must be a full https:// address")
      .nullable(),
  ),
  brewWaterMl: wholeNumber("water amount", 50, 1000, " ml"),
  brewTempC: wholeNumber("temperature", 60, 100, " °C"),
  brewTimeSec: wholeNumber("steeping time", 30, 600, " s"),
  price100: rupeePrice("100 g"),
  stock100: wholeNumber("100 g stock", 0, MAX_STOCK),
  price250: rupeePrice("250 g"),
  stock250: wholeNumber("250 g stock", 0, MAX_STOCK),
  min100: optionalRupeePrice("100 g minimum price"),
  min250: optionalRupeePrice("250 g minimum price"),
  youtubeUrl: z.preprocess(
    (value) => blankToUndefined(value) ?? null,
    z
      .string({ error: "Paste a YouTube link" })
      .trim()
      .max(300, "The video link must be at most 300 characters")
      .refine(
        (url) => parseYoutubeId(url) !== null,
        "Paste a youtube.com/watch?v=, youtu.be/, youtube.com/shorts/ or youtube.com/embed/ link",
      )
      .nullable(),
  ),
  confirmPrice: z.preprocess(
    (value) => value === true || value === "on" || value === "true",
    z.boolean(),
  ),
});

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/**
 * Rules that compare fields (roast for coffee, 250 g vs 100 g price). They're checked on the raw
 * input, not in a superRefine, because Zod skips an object's refinements whenever any single field
 * fails, and the admin should see every problem at once.
 */
function crossFieldErrors(
  input: unknown,
): Partial<Record<ProductFormField, string>> {
  const raw =
    input && typeof input === "object"
      ? (input as Record<string, unknown>)
      : {};
  const errors: Partial<Record<ProductFormField, string>> = {};
  const roast = typeof raw.roastLevel === "string" ? raw.roastLevel.trim() : "";
  if (raw.type === "COFFEE" && roast === "")
    errors.roastLevel = "Coffee needs a roast level";

  const paise = (value: unknown) =>
    typeof value === "string"
      ? rupeesToPaise(value)
      : typeof value === "number"
        ? rupeesToPaise(String(value))
        : null;
  const price100 = paise(raw.price100);
  const price250 = paise(raw.price250);
  for (const [field, price, label] of [
    ["min100", price100, "100 g"],
    ["min250", price250, "250 g"],
  ] as const) {
    const min = paise(raw[field]);
    if (min && price && min > price)
      errors[field] =
        `The ${label} minimum price can't be more than its price (the price is below the minimum)`;
  }
  if (price100 && price250) {
    if (price250 <= price100)
      errors.price250 = "The 250 g price must be more than the 100 g price";
    else if (price250 >= MAX_250G_PRICE_RATIO * price100)
      errors.price250 = `The 250 g price must be less than ${MAX_250G_PRICE_RATIO}× the 100 g price`;
  }
  return errors;
}

/** A validated admin form, ready to save. Money is integer paise. */
export type ProductFormData = {
  name: string;
  /** Present on create only; slugs never change after creation. */
  slug?: string;
  type: (typeof PRODUCT_TYPES)[number];
  origin: string;
  description: string;
  tasteNotes: (typeof TASTE_NOTES)[number][];
  /** null for tea (any roast sent for a tea is dropped). */
  roastLevel: (typeof ROAST_LEVELS)[number] | null;
  /** An https URL, or null for "use the built-in image". */
  imageUrl: string | null;
  brewWaterMl: number;
  brewTempC: number;
  brewTimeSec: number;
  variants: [
    {
      sizeGrams: 100;
      pricePaise: number;
      minPricePaise: number;
      stock: number;
    },
    {
      sizeGrams: 250;
      pricePaise: number;
      minPricePaise: number;
      stock: number;
    },
  ];
  /** 11-character ID, or null for "no video". */
  youtubeVideoId: string | null;
  /** The admin ticked "Confirm" for price warnings. */
  confirmPrice: boolean;
};

export type ProductFormResult =
  | { success: true; data: ProductFormData }
  | { success: false; fieldErrors: Partial<Record<ProductFormField, string>> };

/**
 * Validates the admin product form. "create" requires a slug (the form fills it from the name).
 * "edit" drops the slug from the result: callers reject a slug that differs from the stored one.
 */
export function parseProductForm(
  input: unknown,
  mode: "create" | "edit",
): ProductFormResult {
  const result = productFormBase.safeParse(input ?? {});
  const fieldErrors: Partial<Record<ProductFormField, string>> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const field = String(issue.path[0] ?? "name") as ProductFormField;
      fieldErrors[field] ??= issue.message;
    }
  }
  for (const [field, message] of Object.entries(crossFieldErrors(input)))
    fieldErrors[field as ProductFormField] ??= message;
  if (mode === "create") {
    const raw =
      input && typeof input === "object" && "slug" in input
        ? (input as { slug: unknown }).slug
        : undefined;
    if (typeof raw !== "string" || raw.trim() === "")
      fieldErrors.slug ??= "Slug is required (it's made from the name)";
  }
  if (!result.success || Object.keys(fieldErrors).length > 0)
    return { success: false, fieldErrors };

  const form = result.data;
  return {
    success: true,
    data: {
      name: form.name,
      ...(mode === "create" && form.slug ? { slug: form.slug } : {}),
      type: form.type,
      origin: form.origin,
      description: form.description,
      tasteNotes: form.tasteNotes,
      roastLevel: form.type === "TEA" ? null : form.roastLevel,
      imageUrl: form.imageUrl,
      brewWaterMl: form.brewWaterMl,
      brewTempC: form.brewTempC,
      brewTimeSec: form.brewTimeSec,
      variants: [
        {
          sizeGrams: 100,
          pricePaise: form.price100,
          minPricePaise: form.min100 ?? defaultMinPricePaise(form.price100),
          stock: form.stock100,
        },
        {
          sizeGrams: 250,
          pricePaise: form.price250,
          minPricePaise: form.min250 ?? defaultMinPricePaise(form.price250),
          stock: form.stock250,
        },
      ],
      youtubeVideoId: form.youtubeUrl ? parseYoutubeId(form.youtubeUrl) : null,
      confirmPrice: form.confirmPrice,
    },
  };
}
