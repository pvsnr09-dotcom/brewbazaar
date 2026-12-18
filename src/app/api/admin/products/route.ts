import type { NextRequest } from "next/server";
import { adminProductsQuerySchema } from "@/lib/validation/admin";
import { json, readJson, requireAdminApi } from "@/server/auth/http";
import { createProduct, listAdminProducts } from "@/server/admin-products";
import { expireProductCaches } from "@/server/catalog";

/** GET ?q=&type= → { products } (hidden ones included, stock per pack). ADMIN only. */
export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;
  const query = adminProductsQuerySchema.parse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  return json({ products: await listAdminProducts(query) });
}

/**
 * POST (the admin product form) → 201 { id, slug }. 400 invalid input (field errors),
 * 409 slug already used. The store's caches are expired so the product shows at once.
 */
export async function POST(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;
  const result = await createProduct(await readJson(request));
  if (!result.ok) return json(result, result.status);
  expireProductCaches([result.slug]);
  return json(
    { id: result.id, slug: result.slug, aiCheck: result.aiCheck },
    201,
  );
}
