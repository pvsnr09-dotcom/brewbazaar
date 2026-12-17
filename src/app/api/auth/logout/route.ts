import type { NextRequest } from "next/server";
import { invalidateSession } from "@/server/auth/session";
import {
  clearSessionCookie,
  isCrossSite,
  json,
  sessionToken,
} from "@/server/auth/http";

/** POST → deletes the session row (the old cookie stops working everywhere) and clears it. */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  await invalidateSession(sessionToken(request));
  const response = json({ ok: true });
  clearSessionCookie(response, request);
  return response;
}
