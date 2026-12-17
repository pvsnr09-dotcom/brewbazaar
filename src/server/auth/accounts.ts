import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { LoginInput, SignupInput } from "@/lib/validation/auth";
import { dummyPasswordHash, hashPassword, verifyPassword } from "./password";
import {
  LIMITS,
  checkLimits,
  clearAttempts,
  rateLimitKey,
  recordAttempt,
} from "./rate-limit";
import { createSession, type SessionUser } from "./session";

type SessionGrant = { user: SessionUser; token: string; expiresAt: Date };

export type SignupResult =
  | ({ ok: true } & SessionGrant)
  | { ok: false; reason: "email_taken" }
  | { ok: false; reason: "rate_limited"; retryAfterSec: number };

export type LoginResult =
  | ({ ok: true } & SessionGrant)
  | { ok: false; reason: "invalid_credentials" }
  | { ok: false; reason: "rate_limited"; retryAfterSec: number };

/** Creates a USER account (role is never taken from input) and logs it in. */
export async function signUp(
  input: SignupInput,
  ip: string,
): Promise<SignupResult> {
  const ipKey = rateLimitKey("signup", "ip", ip);
  const attempts = await recordAttempt(ipKey, LIMITS.signupsPerIp);
  if (attempts > LIMITS.signupsPerIp.max) {
    return {
      ok: false,
      reason: "rate_limited",
      retryAfterSec: LIMITS.signupsPerIp.windowSec,
    };
  }

  const passwordHash = await hashPassword(input.password);
  let user: SessionUser;
  try {
    user = await db.user.create({
      data: { email: input.email, passwordHash, name: input.name ?? null },
      select: { id: true, email: true, name: true, role: true },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { ok: false, reason: "email_taken" };
    }
    throw error;
  }
  const session = await createSession(user.id);
  return { ok: true, user, ...session };
}

/**
 * Checks email + password. Unknown email and wrong password give the same result (and take
 * the same bcrypt time). Only FAILED attempts count towards the limits, per email and per IP.
 */
export async function logIn(
  input: LoginInput,
  ip: string,
): Promise<LoginResult> {
  const emailKey = rateLimitKey("login", "email", input.email);
  const ipKey = rateLimitKey("login", "ip", ip);
  // The limit check and the user lookup are independent reads: run them together, so a login
  // costs one database round trip before bcrypt instead of two.
  const [limits, found] = await Promise.all([
    checkLimits([
      { key: emailKey, limit: LIMITS.loginFailuresPerEmail },
      { key: ipKey, limit: LIMITS.loginFailuresPerIp },
    ]),
    db.user.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
      },
    }),
  ]);
  if (limits.waitSec > 0) {
    return { ok: false, reason: "rate_limited", retryAfterSec: limits.waitSec };
  }

  const passwordOk = await verifyPassword(
    input.password,
    found?.passwordHash ?? (await dummyPasswordHash()),
  );

  if (!found || !passwordOk) {
    await Promise.all([
      recordAttempt(emailKey, LIMITS.loginFailuresPerEmail),
      recordAttempt(ipKey, LIMITS.loginFailuresPerIp),
    ]);
    return { ok: false, reason: "invalid_credentials" };
  }

  const { passwordHash: _hash, ...user } = found;
  void _hash;
  // Reset this email's failure count only if there is one (the common case has none).
  const [session] = await Promise.all([
    createSession(user.id),
    limits.activeKeys.has(emailKey) ? clearAttempts(emailKey) : undefined,
  ]);
  return { ok: true, user, ...session };
}
