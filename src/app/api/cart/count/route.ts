import type { NextRequest } from "next/server";
import { json, userFromRequest } from "@/server/auth/http";
import { getCartCount } from "@/server/cart";

/**
 * GET → 200 { count } for the header badge. Logged-out visitors get 0 (not 401), so the badge
 * can ask on every page without errors. Never cached (reads the session cookie).
 */
export async function GET(request: NextRequest) {
  const user = await userFromRequest(request);
  return json({ count: user ? await getCartCount(user.id) : 0 });
}
