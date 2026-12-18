import type { NextRequest } from "next/server";
import { json } from "@/server/auth/http";
import { isCronAuthorised } from "@/server/cron-auth";
import { expireProductCaches } from "@/server/catalog";
import { scanCatalogPrices } from "@/server/ai-price-check";
import { writeOffExpired } from "@/server/batches";
import { runDueSubscriptions } from "@/server/subscriptions";

/**
 * GET /api/cron/subscriptions, called daily by Vercel Cron (vercel.json), which sends
 * `Authorization: Bearer $CRON_SECRET`. Anything else gets 401, including every request when
 * CRON_SECRET isn't set. Running it twice in a month creates one order per subscription.
 * It also writes off expired stock batches (Phase 10.1) and runs the AI price scan (10.2).
 */
export async function GET(request: NextRequest) {
  if (
    !isCronAuthorised(
      request.headers.get("authorization"),
      process.env.CRON_SECRET,
    )
  )
    return json({ error: "unauthorized" }, 401);

  const now = new Date();
  // Phase 10.1: expired batches first, so they never feed today's subscription orders.
  const writtenOff = await writeOffExpired(now);
  const summary = await runDueSubscriptions(now);
  const slugs = [
    ...new Set([...summary.slugs, ...writtenOff.map((w) => w.slug)]),
  ];
  if (slugs.length > 0) expireProductCaches(slugs);
  return json({
    due: summary.due,
    ordered: summary.ordered,
    skipped: summary.skipped,
    failed: summary.failed,
    writtenOffBatches: writtenOff.length,
    // null: AI unavailable (no key), rules check only.
    aiPriceAlerts: await scanCatalogPrices(now),
  });
}
