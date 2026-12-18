import type { NextRequest } from "next/server";
import { json } from "@/server/auth/http";
import { isCronAuthorised } from "@/server/cron-auth";
import { expireProductCaches } from "@/server/catalog";
import { runDueSubscriptions } from "@/server/subscriptions";

/**
 * GET /api/cron/subscriptions, called daily by Vercel Cron (vercel.json), which sends
 * `Authorization: Bearer $CRON_SECRET`. Anything else gets 401, including every request when
 * CRON_SECRET isn't set. Running it twice in a month creates one order per subscription.
 */
export async function GET(request: NextRequest) {
  if (
    !isCronAuthorised(
      request.headers.get("authorization"),
      process.env.CRON_SECRET,
    )
  )
    return json({ error: "unauthorized" }, 401);

  const summary = await runDueSubscriptions(new Date());
  if (summary.slugs.length > 0) expireProductCaches(summary.slugs);
  return json({
    due: summary.due,
    ordered: summary.ordered,
    skipped: summary.skipped,
    failed: summary.failed,
  });
}
