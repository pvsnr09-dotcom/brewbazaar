import type { NextRequest } from "next/server";
import { json, userFromRequest } from "@/server/auth/http";

/** GET → 200 { user } for a valid session, 401 otherwise. Reads request cookies, so it is
 *  never prerendered or cached. */
export async function GET(request: NextRequest) {
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);
  return json({ user });
}
