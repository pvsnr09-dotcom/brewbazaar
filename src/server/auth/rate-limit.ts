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
} as const;

export type Limit = { max: number; windowSec: number };

export function rateLimitKey(
  action: string,
  scope: "email" | "ip",
  value: string,
): string {
  return `${action}:${scope}:${hmac(value.toLowerCase())}`;
}

/** Seconds until the longest-blocking key resets, or 0 if none of them is at its limit. */
export async function blockedForSeconds(
  checks: { key: string; limit: Limit }[],
): Promise<number> {
  if (checks.length === 0) return 0;
  const rows = await db.rateLimit.findMany({
    where: {
      key: { in: checks.map((c) => c.key) },
      resetAt: { gt: new Date() },
    },
    select: { key: true, count: true, resetAt: true },
  });
  let wait = 0;
  for (const row of rows) {
    const limit = checks.find((c) => c.key === row.key)!.limit;
    if (row.count >= limit.max) {
      wait = Math.max(
        wait,
        Math.ceil((row.resetAt.getTime() - Date.now()) / 1000),
      );
    }
  }
  return wait;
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
