import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { hmac, isWellFormedToken, newSessionToken } from "./crypto";

export const SESSION_COOKIE = "bb_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** What the app knows about a logged-in user. Never includes passwordHash. */
export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  role: Role;
};

const SESSION_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
} as const;

/** Creates a session row and returns the raw token for the cookie (stored only as an HMAC). */
export async function createSession(
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.session.create({ data: { id: hmac(token), userId, expiresAt } });
  return { token, expiresAt };
}

/** The user behind a session token, or null if the token is malformed, unknown or expired. */
export async function validateSessionToken(
  token: string | undefined,
): Promise<SessionUser | null> {
  if (!token || !isWellFormedToken(token)) return null;
  const id = hmac(token);
  const session = await db.session.findUnique({
    where: { id },
    select: { expiresAt: true, user: { select: SESSION_USER_SELECT } },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await db.session.deleteMany({ where: { id } });
    return null;
  }
  return session.user;
}

/** Deletes the session, so the cookie stops working everywhere at once. Idempotent. */
export async function invalidateSession(
  token: string | undefined,
): Promise<void> {
  if (!token || !isWellFormedToken(token)) return;
  await db.session.deleteMany({ where: { id: hmac(token) } });
}

/** Cookie attributes: httpOnly, SameSite=Lax, path /, Secure whenever served over HTTPS. */
export function sessionCookieOptions(secure: boolean, expires: Date) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
}
