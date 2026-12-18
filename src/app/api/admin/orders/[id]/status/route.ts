import type { NextRequest } from "next/server";
import { fieldErrors } from "@/lib/validation/auth";
import { advanceSchema } from "@/lib/validation/admin";
import { json, readJson, requireAdminApi } from "@/server/auth/http";
import { advanceOrder } from "@/server/fulfilment";

/**
 * POST { next } → 200 { status }: moves a PAID order one step forward. 409 when `next` isn't the
 * one step after the current status (backwards, skipping, cancelled, already moved). ADMIN only.
 */
export async function POST(
  request: NextRequest,
  { params }: RouteContext<"/api/admin/orders/[id]/status">,
) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;
  const parsed = advanceSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success)
    return json(
      { error: "invalid_input", fieldErrors: fieldErrors(parsed.error) },
      400,
    );
  const result = await advanceOrder(
    guard.user.id,
    (await params).id,
    parsed.data.next,
  );
  if (result.ok) return json({ status: result.status });
  if (result.status === 404) return json({ error: "not_found" }, 404);
  return json(
    {
      error: "invalid_transition",
      current: result.current,
      message:
        "The order can only move forward one step at a time. Reload to see its current status.",
    },
    409,
  );
}
