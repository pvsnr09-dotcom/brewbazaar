import type { NextRequest } from "next/server";
import { updateCartItemSchema } from "@/lib/cart-rules";
import { fieldErrors } from "@/lib/validation/auth";
import {
  isCrossSite,
  json,
  readJson,
  userFromRequest,
} from "@/server/auth/http";
import { removeCartItem, updateCartItem } from "@/server/cart";

type Context = RouteContext<"/api/cart/items/[id]">;

/** PATCH { quantity } → 200 { line }. 400 if the quantity is outside 1..stock; 404 if the line
 *  isn't in this user's cart (another user's line looks exactly like a missing one). */
export async function PATCH(request: NextRequest, ctx: Context) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const parsed = updateCartItemSchema.safeParse(
    (await readJson(request)) ?? {},
  );
  if (!parsed.success)
    return json(
      { error: "invalid_input", fieldErrors: fieldErrors(parsed.error) },
      400,
    );

  const { id } = await ctx.params;
  const result = await updateCartItem(user.id, id, parsed.data.quantity);
  if (!result.ok)
    return json(
      { error: result.error, message: result.message },
      result.status,
    );
  return json({ line: result.line });
}

/** DELETE → 204. 404 if the line isn't in this user's cart. */
export async function DELETE(request: NextRequest, ctx: Context) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const { id } = await ctx.params;
  const result = await removeCartItem(user.id, id);
  if (!result.ok)
    return json(
      { error: result.error, message: result.message },
      result.status,
    );
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
