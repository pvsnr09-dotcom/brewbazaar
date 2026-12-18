import type { NextRequest } from "next/server";
import { geoQuerySchema } from "@/lib/geo";
import {
  clientIp,
  isCrossSite,
  json,
  userFromRequest,
} from "@/server/auth/http";
import {
  LIMITS,
  checkLimits,
  rateLimitKey,
  recordAttempt,
} from "@/server/auth/rate-limit";
import { reverseGeocode } from "@/server/geo";

/**
 * GET /api/geo/reverse?lat=…&lon=… → 200 { city, pincode, state } (any of them may be null).
 * Logged in only (it serves the checkout and subscribe address forms). The coordinates are
 * validated and rounded to 3 decimals; lookups are limited per IP.
 * 400 invalid_input · 401 unauthenticated · 429 rate_limited · 503 unavailable.
 */
export async function GET(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const parsed = geoQuerySchema.safeParse({
    lat: request.nextUrl.searchParams.get("lat") ?? undefined,
    lon: request.nextUrl.searchParams.get("lon") ?? undefined,
  });
  if (!parsed.success) {
    return json(
      {
        error: "invalid_input",
        message: parsed.error.issues[0]?.message ?? "Invalid coordinates.",
      },
      400,
    );
  }

  const key = rateLimitKey("geo", "ip", clientIp(request));
  const limit = LIMITS.geoLookupsPerIp;
  const { waitSec } = await checkLimits([{ key, limit }]);
  if (waitSec > 0) {
    return json(
      {
        error: "rate_limited",
        message: "Too many location lookups. Type your address instead.",
      },
      429,
      { "Retry-After": String(waitSec) },
    );
  }
  await recordAttempt(key, limit);

  const result = await reverseGeocode(parsed.data.lat, parsed.data.lon);
  if (!result.ok) {
    return json(
      {
        error: "unavailable",
        message:
          "The location service isn't available right now. Type your address instead.",
      },
      503,
    );
  }
  return json(result.address);
}
