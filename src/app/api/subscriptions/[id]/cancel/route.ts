import type { NextRequest } from "next/server";
import { subscriptionIdSchema } from "@/lib/subscriptions";
import { isCrossSite, json, userFromRequest } from "@/server/auth/http";
import { cancelSubscription } from "@/server/subscriptions";

/**
 * POST /api/subscriptions/[id]/cancel → 200 { status: "CANCELLED" }.
 * Ownership is checked on the server: another user's subscription answers 404, like a missing one.
 */
export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/subscriptions/[id]/cancel">,
) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const parsed = subscriptionIdSchema.safeParse((await ctx.params).id);
  if (!parsed.success) return json({ error: "not_found" }, 404);

  const result = await cancelSubscription(user.id, parsed.data);
  if (!result.ok) return json({ error: "not_found" }, 404);
  return json({ status: "CANCELLED" });
}
