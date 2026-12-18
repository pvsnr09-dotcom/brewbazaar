import type { NextRequest } from "next/server";
import { json, readJson, requireAdminApi } from "@/server/auth/http";
import { getAdminProduct, updateProduct } from "@/server/admin-products";
import { expireProductCaches } from "@/server/catalog";

/** GET → { product } (hidden too). 404 unknown id. ADMIN only. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/admin/products/[id]">,
) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;
  const product = await getAdminProduct((await params).id);
  if (!product) return json({ error: "not_found" }, 404);
  return json({ product });
}

/**
 * PATCH (the admin product form) → 200 { id, slug }. 400 invalid input or a changed slug,
 * 404 unknown id. Expires the store caches for this product.
 */
export async function PATCH(
  request: NextRequest,
  { params }: RouteContext<"/api/admin/products/[id]">,
) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;
  const result = await updateProduct(
    (await params).id,
    await readJson(request),
  );
  if (!result.ok) return json(result, result.status);
  expireProductCaches([result.slug]);
  return json({ id: result.id, slug: result.slug, aiCheck: result.aiCheck });
}
