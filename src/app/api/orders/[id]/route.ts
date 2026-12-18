import type { NextRequest } from "next/server";
import { json, userFromRequest } from "@/server/auth/http";
import { getOrderForUser } from "@/server/orders";

/** GET → 200 { order } for the owner. Another user's order and a missing one both get 404. */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/orders/[id]">,
) {
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);
  const { id } = await ctx.params;
  const order = await getOrderForUser(user.id, id);
  if (!order) return json({ error: "not_found" }, 404);
  return json({ order });
}
