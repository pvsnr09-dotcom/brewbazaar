import type { NextRequest } from "next/server";
import { fieldErrors } from "@/lib/validation/auth";
import { visibilitySchema } from "@/lib/validation/admin";
import { json, readJson, requireAdminApi } from "@/server/auth/http";
import { setProductActive } from "@/server/admin-products";
import { expireProductCaches } from "@/server/catalog";

/** POST { active } → 200 { slug, active }: hides or shows a product. 404 unknown id. ADMIN only. */
export async function POST(
  request: NextRequest,
  { params }: RouteContext<"/api/admin/products/[id]/visibility">,
) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;
  const parsed = visibilitySchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success)
    return json(
      { error: "invalid_input", fieldErrors: fieldErrors(parsed.error) },
      400,
    );
  const slug = await setProductActive((await params).id, parsed.data.active);
  if (!slug) return json({ error: "not_found" }, 404);
  expireProductCaches([slug]);
  return json({ slug, active: parsed.data.active });
}
