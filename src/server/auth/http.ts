import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_COOKIE,
  sessionCookieOptions,
  validateSessionToken,
} from "./session";

/** Helpers for auth route handlers. They read/write cookies on the request/response objects
 *  (not next/headers), so the handlers also run in integration tests outside Next.js. */

const NO_STORE = { "Cache-Control": "no-store" };

export function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return NextResponse.json(body, {
    status,
    headers: { ...NO_STORE, ...headers },
  });
}

/** Client IP as set by Vercel's edge (x-forwarded-for / x-real-ip); "unknown" locally. */
export function clientIp(request: NextRequest): string {
  const forwarded = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

function isHttps(request: NextRequest): boolean {
  return (
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https" ||
    process.env.VERCEL === "1"
  );
}

/**
 * Browsers always send Origin on POST. Reject a POST whose Origin is another site (CSRF defence
 * on top of SameSite=Lax). Requests without Origin (curl, the benchmark) are allowed.
 */
export function isCrossSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export function setSessionCookie(
  response: NextResponse,
  request: NextRequest,
  token: string,
  expiresAt: Date,
) {
  response.cookies.set(
    SESSION_COOKIE,
    token,
    sessionCookieOptions(isHttps(request), expiresAt),
  );
}

export function clearSessionCookie(
  response: NextResponse,
  request: NextRequest,
) {
  response.cookies.set(
    SESSION_COOKIE,
    "",
    sessionCookieOptions(isHttps(request), new Date(0)),
  );
}

export function sessionToken(request: NextRequest): string | undefined {
  return request.cookies.get(SESSION_COOKIE)?.value;
}

export function userFromRequest(request: NextRequest) {
  return validateSessionToken(sessionToken(request));
}

/** Parses a JSON body; returns undefined for anything that isn't a JSON object. */
export async function readJson(
  request: NextRequest,
): Promise<Record<string, unknown> | undefined> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Server-side role check for admin route handlers (the proxy doesn't cover /api):
 * cross-site POST/PATCH → 403, logged out → 401, any role but ADMIN → 403.
 * Returns the admin user, or the response to send.
 */
export async function requireAdminApi(
  request: NextRequest,
): Promise<
  | { ok: true; user: NonNullable<Awaited<ReturnType<typeof userFromRequest>>> }
  | { ok: false; response: NextResponse }
> {
  if (request.method !== "GET" && isCrossSite(request))
    return { ok: false, response: json({ error: "forbidden" }, 403) };
  const user = await userFromRequest(request);
  if (!user)
    return { ok: false, response: json({ error: "unauthenticated" }, 401) };
  if (user.role !== "ADMIN")
    return { ok: false, response: json({ error: "forbidden" }, 403) };
  return { ok: true, user };
}
