import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  type PriceViolation,
  type PricedLine,
  priceViolations,
} from "@/lib/price-rules";
import { markdownsFor } from "@/server/batches";

/**
 * The wrong-price guard (Phase 9.1), shared by every order path: checkout, the first
 * subscription order and the subscription cron. It re-reads every price from the DB (never the
 * client), applies any expiry markdown, and has the final say on whether the order may go on.
 */

type Client = Prisma.TransactionClient | typeof db;

export type GuardResult =
  | { ok: true; lines: PricedLine[]; totalPaise: number }
  | { ok: false; violations: PriceViolation[] };

export async function priceGuard(
  client: Client,
  lines: { variantId: string; quantity: number }[],
  { now = new Date() }: { now?: Date } = {},
): Promise<GuardResult> {
  const ids = [...new Set(lines.map((l) => l.variantId))];
  const variants = await client.productVariant.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      sizeGrams: true,
      pricePaise: true,
      minPricePaise: true,
      product: { select: { name: true } },
    },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));
  const markdowns = await markdownsFor(client, ids, now);

  const priced: PricedLine[] = [];
  for (const line of lines) {
    const v = byId.get(line.variantId);
    if (!v) continue; // a vanished pack is the caller's "unavailable" case, not a price issue
    priced.push({
      variantId: v.id,
      productName: v.product.name,
      sizeGrams: v.sizeGrams,
      quantity: line.quantity,
      listPricePaise: v.pricePaise,
      unitPricePaise: markdowns.get(v.id)?.unitPricePaise ?? v.pricePaise,
      minPricePaise: v.minPricePaise,
    });
  }
  const violations = priceViolations(priced);
  if (violations.length > 0) return { ok: false, violations };
  return {
    ok: true,
    lines: priced,
    totalPaise: priced.reduce((s, l) => s + l.unitPricePaise * l.quantity, 0),
  };
}

/** One PriceAlert row per violation. Written outside the (rolled back) order transaction. */
export async function recordPriceAlerts(
  violations: PriceViolation[],
  source: "checkout" | "subscription",
  client: Client = db,
): Promise<void> {
  if (violations.length === 0) return;
  await client.priceAlert.createMany({
    data: violations.map((v) => ({
      variantId: v.variantId,
      productName: v.productName,
      sizeGrams: v.sizeGrams,
      attemptedPricePaise: v.attemptedPricePaise,
      reason: v.reason,
      source,
      detail: v.detail,
    })),
  });
}

export type PriceAlertRow = {
  id: string;
  productName: string;
  sizeGrams: number;
  attemptedPricePaise: number;
  reason: string;
  source: string;
  detail: string | null;
  createdAt: Date;
};

export async function listPriceAlerts(take = 200): Promise<PriceAlertRow[]> {
  return db.priceAlert.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      productName: true,
      sizeGrams: true,
      attemptedPricePaise: true,
      reason: true,
      source: true,
      detail: true,
      createdAt: true,
    },
  });
}
