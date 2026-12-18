import { z } from "zod";
import { FULFILMENT_STATUSES } from "@/lib/fulfilment";
import { PRODUCT_TYPES } from "@/lib/validation/product";

/** Admin list filters from the URL. Bad values are dropped (the page still renders). */

const one = (value: unknown) => (Array.isArray(value) ? value[0] : value);

export const adminProductsQuerySchema = z.object({
  q: z.preprocess(
    one,
    z
      .string()
      .trim()
      .max(60)
      .regex(/^[\p{L}\p{N} '&-]*$/u)
      .optional()
      .catch(undefined),
  ),
  type: z.preprocess(one, z.enum(PRODUCT_TYPES).optional().catch(undefined)),
});

export const ORDER_STATUSES = ["PAID", "FAILED", "CANCELLED"] as const;

export const adminOrdersQuerySchema = z.object({
  status: z.preprocess(one, z.enum(ORDER_STATUSES).optional().catch(undefined)),
  fulfilment: z.preprocess(
    one,
    z.enum(FULFILMENT_STATUSES).optional().catch(undefined),
  ),
  page: z.preprocess(
    one,
    z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
  ),
});

/** POST /api/admin/orders/[id]/status: the one next status (the server checks it's one step). */
export const advanceSchema = z.object({
  next: z.enum(FULFILMENT_STATUSES, { error: "Choose the next status" }),
});

const blankToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value;

/** PATCH /api/admin/orders/[id]: courier and tracking number (either may be cleared). */
export const trackingSchema = z.object({
  courierName: z.preprocess(
    blankToNull,
    z
      .string({ error: "Enter the courier's name" })
      .trim()
      .min(2, "Courier name must be 2–60 characters")
      .max(60, "Courier name must be 2–60 characters")
      .nullable(),
  ),
  trackingNumber: z.preprocess(
    blankToNull,
    z
      .string({ error: "Enter the tracking number" })
      .trim()
      .regex(
        /^[A-Za-z0-9-]{4,40}$/,
        "Tracking number: 4–40 letters, digits or hyphens",
      )
      .nullable(),
  ),
});

/** POST /api/admin/products/[id]/batches: a new expiry batch for one pack. */
export const batchSchema = z.object({
  sizeGrams: z.preprocess(
    (v) => (typeof v === "string" ? Number(v) : v),
    z.union([z.literal(100), z.literal(250)], {
      error: "Choose 100 g or 250 g",
    }),
  ),
  quantity: z.preprocess(
    (v) => (typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : v),
    z
      .number({ error: "Enter the number of packs" })
      .int("Enter a whole number of packs")
      .min(1, "Quantity must be 1–100000")
      .max(100_000, "Quantity must be 1–100000"),
  ),
  expiresOn: z
    .string({ error: "Enter the expiry date" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the expiry date")
    .refine(
      (d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)),
      "Enter a real date",
    ),
});

/** POST /api/admin/products/[id]/visibility */
export const visibilitySchema = z.object({
  active: z.boolean({ error: "active must be true or false" }),
});
