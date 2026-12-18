import type { NextRequest } from "next/server";
import { json, userFromRequest } from "@/server/auth/http";
import { getCart } from "@/server/cart";

/** GET → 200 { cart } for the logged-in user (prices from the database), 401 otherwise. */
export async function GET(request: NextRequest) {
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);
  return json({ cart: await getCart(user.id) });
}
