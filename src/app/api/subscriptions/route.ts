import type { NextRequest } from "next/server";
import {
  isCrossSite,
  json,
  readJson,
  userFromRequest,
} from "@/server/auth/http";
import { expireProductCaches } from "@/server/catalog";
import { subscribe } from "@/server/subscriptions";

/**
 * POST { variantId, grind, quantity, address…, cardNumber, expiry, cvc } (mock payment).
 * - 201 { subscriptionId, orderId }: subscribed, and the first order is PAID.
 * - 200 { subscriptionId, replayed: true }: already subscribed to this pack and grind.
 * - 400 invalid input or not a test card · 401 · 402 declined (nothing created) · 403 cross-site
 * - 404 unknown or hidden product · 409 out of stock (nothing created).
 * The request body is never logged (it contains card details).
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const result = await subscribe(user.id, await readJson(request));
  if (!result.ok) return json(result, result.status);

  if (result.slugs.length > 0) expireProductCaches(result.slugs);
  return json(
    {
      subscriptionId: result.subscriptionId,
      orderId: result.orderId,
      replayed: result.replayed,
    },
    result.replayed ? 200 : 201,
  );
}
