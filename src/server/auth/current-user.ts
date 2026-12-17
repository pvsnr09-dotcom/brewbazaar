import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { loginPathFor } from "@/lib/auth-paths";
import {
  SESSION_COOKIE,
  type SessionUser,
  validateSessionToken,
} from "./session";

/**
 * Data Access Layer for Server Components. Reads the session cookie at request time, so callers
 * must sit inside <Suspense> (Cache Components). React cache() dedupes it within one request.
 * Not "use cache: private": a cached copy could outlive a logout during client navigation.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return validateSessionToken(token);
});

/** The logged-in user, or a redirect to /login?next=<path>. */
export async function requireUser(returnTo: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(loginPathFor(returnTo));
  return user;
}

/** An ADMIN user. Logged out → login; any other role → not found (the page isn't revealed). */
export async function requireAdmin(returnTo: string): Promise<SessionUser> {
  const user = await requireUser(returnTo);
  if (user.role !== "ADMIN") notFound();
  return user;
}
