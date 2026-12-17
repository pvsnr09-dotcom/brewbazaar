import type { NextRequest } from "next/server";
import { getAdminSummary } from "@/server/admin";
import { json, userFromRequest } from "@/server/auth/http";

/** GET → 401 logged out, 403 for a non-admin, 200 { summary } for an ADMIN.
 *  The role is checked here on the server; the proxy doesn't cover /api. */
export async function GET(request: NextRequest) {
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);
  if (user.role !== "ADMIN") return json({ error: "forbidden" }, 403);
  return json({ summary: await getAdminSummary() });
}
