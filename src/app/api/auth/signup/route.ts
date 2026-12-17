import type { NextRequest } from "next/server";
import { fieldErrors, signupSchema } from "@/lib/validation/auth";
import { signUp } from "@/server/auth/accounts";
import {
  clientIp,
  isCrossSite,
  json,
  readJson,
  setSessionCookie,
} from "@/server/auth/http";

/** POST { email, password, name? } → 201 { user } + session cookie. */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);

  const parsed = signupSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) {
    return json(
      { error: "invalid_input", fieldErrors: fieldErrors(parsed.error) },
      400,
    );
  }

  const result = await signUp(parsed.data, clientIp(request));
  if (!result.ok) {
    if (result.reason === "rate_limited") {
      return json(
        {
          error: "rate_limited",
          message:
            "Too many sign-ups from this network. Please try again later.",
        },
        429,
        { "Retry-After": String(result.retryAfterSec) },
      );
    }
    return json(
      {
        error: "email_taken",
        message: "An account with this email already exists. Log in instead.",
      },
      409,
    );
  }

  const response = json({ user: result.user }, 201);
  setSessionCookie(response, request, result.token, result.expiresAt);
  return response;
}
