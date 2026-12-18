import { z } from "zod";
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
  page: z.preprocess(
    one,
    z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
  ),
});

/** POST /api/admin/products/[id]/visibility */
export const visibilitySchema = z.object({
  active: z.boolean({ error: "active must be true or false" }),
});
