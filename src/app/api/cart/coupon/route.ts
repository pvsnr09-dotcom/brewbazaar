import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  isCrossSite,
  json,
  readJson,
  userFromRequest,
} from "@/server/auth/http";
import { getCart } from "@/server/cart";
import { setCartCoupon } from "@/server/coupons";

const bodySchema = z.object({ code: z.string().max(40) });

/** POST { code } applies a coupon to the cart (checked on server prices); DELETE removes it. */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);
  const parsed = bodySchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success)
    return json(
      { error: "invalid_coupon", message: "This code isn't valid" },
      400,
    );
  const cart = await getCart(user.id);
  const result = await setCartCoupon(
    user.id,
    parsed.data.code,
    cart.subtotalPaise,
  );
  if (!result.ok)
    return json({ error: "invalid_coupon", message: result.message }, 400);
  return json(result);
}

export async function DELETE(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);
  await setCartCoupon(user.id, null, 0);
  return json({ removed: true });
}
