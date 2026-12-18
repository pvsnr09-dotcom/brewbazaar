import type { NextRequest } from "next/server";
import { isCrossSite, json, userFromRequest } from "@/server/auth/http";
import { expireProductCaches } from "@/server/catalog";
import { cancelOrder } from "@/server/fulfilment";

/**
 * POST /api/orders/[id]/cancel → 200 { status: "CANCELLED", changed }. Only the owner, only while
 * PLACED (409 after that); another user's order answers 404, like a missing one. Idempotent.
 */
export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/orders/[id]/cancel">,
) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const result = await cancelOrder(user.id, (await ctx.params).id);
  if (!result.ok) {
    if (result.status === 404) return json({ error: "not_found" }, 404);
    return json({ error: result.error, message: result.message }, 409);
  }
  if (result.slugs.length > 0) expireProductCaches(result.slugs);
  return json({ status: "CANCELLED", changed: result.changed });
}
