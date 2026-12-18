import type { NextRequest } from "next/server";
import { fieldErrors } from "@/lib/validation/auth";
import { trackingSchema } from "@/lib/validation/admin";
import { json, readJson, requireAdminApi } from "@/server/auth/http";
import { setTracking } from "@/server/fulfilment";

/** PATCH { courierName, trackingNumber } → 200: saves the courier details. ADMIN only. */
export async function PATCH(
  request: NextRequest,
  { params }: RouteContext<"/api/admin/orders/[id]">,
) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;
  const parsed = trackingSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success)
    return json(
      { error: "invalid_input", fieldErrors: fieldErrors(parsed.error) },
      400,
    );
  const saved = await setTracking((await params).id, parsed.data);
  if (!saved) return json({ error: "not_found" }, 404);
  return json(parsed.data);
}
