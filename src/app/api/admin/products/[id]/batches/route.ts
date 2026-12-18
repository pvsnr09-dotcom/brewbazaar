import type { NextRequest } from "next/server";
import { fieldErrors } from "@/lib/validation/auth";
import { batchSchema } from "@/lib/validation/admin";
import { json, readJson, requireAdminApi } from "@/server/auth/http";
import { isProductId } from "@/server/admin-products";
import { addBatch } from "@/server/batches";
import { expireProductCaches } from "@/server/catalog";

/**
 * POST { sizeGrams, quantity, expiresOn: "YYYY-MM-DD" } → 201: adds an expiry batch to a pack and
 * its units to the pack's stock (one transaction). The batch expires at the start of that day
 * (India time). The date must be in the future. ADMIN only.
 */
export async function POST(
  request: NextRequest,
  { params }: RouteContext<"/api/admin/products/[id]/batches">,
) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;
  const parsed = batchSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success)
    return json(
      { error: "invalid_input", fieldErrors: fieldErrors(parsed.error) },
      400,
    );
  const expiresAt = new Date(`${parsed.data.expiresOn}T00:00:00+05:30`);
  if (expiresAt.getTime() <= Date.now())
    return json(
      {
        error: "invalid_input",
        fieldErrors: { expiresOn: "The expiry date must be in the future" },
      },
      400,
    );
  const id = (await params).id;
  if (!isProductId(id)) return json({ error: "not_found" }, 404);
  const saved = await addBatch(id, {
    sizeGrams: parsed.data.sizeGrams,
    quantity: parsed.data.quantity,
    expiresAt,
  });
  if (!saved) return json({ error: "not_found" }, 404);
  expireProductCaches([saved.slug]);
  return json({ ok: true }, 201);
}
