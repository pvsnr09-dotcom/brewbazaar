import type { NextRequest } from "next/server";
import { addToCartSchema } from "@/lib/cart-rules";
import { fieldErrors } from "@/lib/validation/auth";
import {
  isCrossSite,
  json,
  readJson,
  userFromRequest,
} from "@/server/auth/http";
import { addToCart } from "@/server/cart";

/**
 * POST { variantId, grind?, quantity? } → 201 { line }.
 * 401 logged out; 400 bad input, coffee without a grind, tea with a grind, or more than the
 * stock; 404 unknown pack or hidden product. The price is never taken from the request.
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const parsed = addToCartSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success)
    return json(
      { error: "invalid_input", fieldErrors: fieldErrors(parsed.error) },
      400,
    );

  const result = await addToCart(user.id, parsed.data);
  if (!result.ok)
    return json(
      { error: result.error, message: result.message },
      result.status,
    );
  return json({ line: result.line }, 201);
}
