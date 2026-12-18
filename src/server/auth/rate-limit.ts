import { db } from "@/lib/db";
import { hmac } from "./crypto";

/**
 * Fixed-window counters in Postgres (table rate_limit), shared by every server instance.
 * Keys are "<action>:<scope>:<HMAC of the IP or email>", so no raw IPs or emails are stored.
 */
export const LIMITS = {
  /** Failed logins for one email address. */
  loginFailuresPerEmail: { max: 5, windowSec: 15 * 60 },
  /** Failed logins from one IP address (any email). */
  loginFailuresPerIp: { max: 20, windowSec: 15 * 60 },
  /** Sign-up attempts from one IP address. */
  signupsPerIp: { max: 10, windowSec: 60 * 60 },
  /** "Use my location" lookups from one IP address (each may reach Nominatim). */
  geoLookupsPerIp: { max: 20, windowSec: 10 * 60 },
  /** AI taste-match quizzes from one IP address (each may call the model). */
  tasteMatchPerIp: { max: 10, windowSec: 60 * 60 },
  /** Chat messages from one IP address. */
  chatPerIp: { max: 60, windowSec: 10 * 60 },
} as const;

export type Limit = { max: number; windowSec: number };

export function rateLimitKey(
  action: string,
  scope: "email" | "ip",
  value: string,
): string {
  return `${action}:${scope}:${hmac(value.toLowerCase())}`;
}

/**
 * One query for several keys: how many seconds until the longest-blocking key resets (0 if none
 * is at its limit), and which keys currently have a live counter (so callers can skip clearing
 * keys that don't exist).
 */
export async function checkLimits(
  checks: { key: string; limit: Limit }[],
): Promise<{ waitSec: number; activeKeys: Set<string> }> {
  if (checks.length === 0) return { waitSec: 0, activeKeys: new Set() };
  const rows = await db.rateLimit.findMany({
    where: {
      key: { in: checks.map((c) => c.key) },
      resetAt: { gt: new Date() },
    },
    select: { key: true, count: true, resetAt: true },
  });
  let waitSec = 0;
  for (const row of rows) {
    const limit = checks.find((c) => c.key === row.key)!.limit;
    if (row.count >= limit.max) {
      waitSec = Math.max(
        waitSec,
        Math.ceil((row.resetAt.getTime() - Date.now()) / 1000),
      );
    }
  }
  return { waitSec, activeKeys: new Set(rows.map((row) => row.key)) };
}

/**
 * Counts one attempt atomically (a single INSERT … ON CONFLICT, safe under concurrency) and
 * returns the new count. An expired window restarts at 1.
 */
export async function recordAttempt(
  key: string,
  limit: Limit,
): Promise<number> {
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "rate_limit" ("key", "count", "reset_at")
    VALUES (${key}, 1, (now() AT TIME ZONE 'UTC') + (${limit.windowSec}::int * interval '1 second'))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "rate_limit"."reset_at" <= (now() AT TIME ZONE 'UTC') THEN 1
                     ELSE "rate_limit"."count" + 1 END,
      "reset_at" = CASE WHEN "rate_limit"."reset_at" <= (now() AT TIME ZONE 'UTC') THEN EXCLUDED."reset_at"
                        ELSE "rate_limit"."reset_at" END
    RETURNING "count"`;
  return Number(row?.count ?? 1);
}

/** Forgets a key (e.g. an email's failed-login count after a successful login). */
export async function clearAttempts(key: string): Promise<void> {
  await db.rateLimit.deleteMany({ where: { key } });
}
