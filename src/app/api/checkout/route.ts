import type { NextRequest } from "next/server";
import {
  isCrossSite,
  json,
  readJson,
  userFromRequest,
} from "@/server/auth/http";
import { expireProductCaches } from "@/server/catalog";
import { placeOrder } from "@/server/checkout";

/**
 * POST { address…, cardNumber, expiry, cvc, idempotencyKey } (mock payment).
 * - 200 { orderId, status: "PAID" }: paid; repeating the same key returns the same order.
 * - 402 { orderId, error: "card_declined" }: a FAILED order is recorded; stock and cart unchanged.
 * - 400: invalid input, a card that isn't a test card (no order), or an empty cart.
 * - 409: not enough stock / product no longer available (nothing changes), or a key that
 *   belongs to someone else.
 * The request body is never logged (it contains card details).
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const result = await placeOrder(user.id, await readJson(request));
  // Failure bodies carry ok: false, the status and the error code (never any card data).
  if (!result.ok) return json(result, result.status);

  // Stock changed: the catalogue's "Sold out" badges must catch up (product pages read
  // price and stock uncached anyway).
  if (result.slugs.length > 0) expireProductCaches(result.slugs);
  return json({
    orderId: result.orderId,
    status: result.status,
    replayed: result.replayed,
  });
}
