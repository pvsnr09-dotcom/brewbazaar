import type { NextRequest } from "next/server";
import { fieldErrors, loginSchema } from "@/lib/validation/auth";
import { logIn } from "@/server/auth/accounts";
import {
  clientIp,
  isCrossSite,
  json,
  readJson,
  setSessionCookie,
} from "@/server/auth/http";

const INVALID = {
  error: "invalid_credentials",
  message: "Email or password is incorrect.",
};

/** POST { email, password } → 200 { user } + session cookie. Same 401 for unknown email and
 *  wrong password, so the response never reveals whether an account exists. */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);

  const parsed = loginSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    // An over-long password is just a wrong password: don't single it out.
    if (errors.password === INVALID.message) return json(INVALID, 401);
    return json({ error: "invalid_input", fieldErrors: errors }, 400);
  }

  const result = await logIn(parsed.data, clientIp(request));
  if (!result.ok) {
    if (result.reason === "rate_limited") {
      return json(
        {
          error: "rate_limited",
          message: "Too many failed attempts. Please try again later.",
        },
        429,
        { "Retry-After": String(result.retryAfterSec) },
      );
    }
    return json(INVALID, 401);
  }

  const response = json({ user: result.user });
  setSessionCookie(response, request, result.token, result.expiresAt);
  return response;
}
