import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { applyMarkdown, markdownPercent } from "@/lib/price-rules";

/**
 * Expiry batches (Phase 10.1).
 *
 * - ProductVariant.stock is the total and is changed in the same transaction as the batches.
 * - Stock not in any batch (seeded or test data from before batches, or an admin stock edit) is
 *   the "unbatched" remainder: it has no expiry and is sold after every batch.
 * - Sellable = units in unexpired batches + the unbatched remainder. Units in an expired batch
 *   are never sold; the daily cron writes them off (quantity → 0, rows kept).
 * - Orders take units first-expiry-first-out (FEFO) and record which batches they used, so a
 *   cancel puts them back in the same batches.
 */

type Client = Prisma.TransactionClient | typeof db;
type Tx = Prisma.TransactionClient;

export const DAY_MS = 86_400_000;

/** Whole days from `now` until `expiresAt`, rounded up (exactly 60 days → 60). */
export function daysUntil(expiresAt: Date, now: Date): number {
  return Math.ceil((expiresAt.getTime() - now.getTime()) / DAY_MS);
}

export type Markdown = {
  percent: number;
  unitPricePaise: number;
  expiresAt: Date;
};

type BatchRow = {
  id: string;
  variantId: string;
  quantity: number;
  expiresAt: Date;
};

/**
 * The expiry markdown per pack, from the batch that will be sold next (the earliest unexpired
 * batch with units). Packs with no markdown are absent from the map.
 */
export async function markdownsFor(
  client: Client,
  variantIds: string[],
  now: Date,
): Promise<Map<string, Markdown>> {
  const map = new Map<string, Markdown>();
  if (variantIds.length === 0) return map;
  const [batches, variants] = await Promise.all([
    client.stockBatch.findMany({
      where: {
        variantId: { in: variantIds },
        quantity: { gt: 0 },
        expiresAt: { gt: now },
      },
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
      select: { variantId: true, expiresAt: true },
    }),
    client.productVariant.findMany({
      where: { id: { in: variantIds } },
      select: { id: true, pricePaise: true },
    }),
  ]);
  const price = new Map(variants.map((v) => [v.id, v.pricePaise]));
  for (const batch of batches) {
    if (map.has(batch.variantId)) continue;
    const percent = markdownPercent(daysUntil(batch.expiresAt, now));
    const list = price.get(batch.variantId);
    if (percent === 0 || list === undefined) {
      // The next batch isn't close to expiry: no markdown for this pack.
      map.set(batch.variantId, {
        percent: 0,
        unitPricePaise: list ?? 0,
        expiresAt: batch.expiresAt,
      });
      continue;
    }
    map.set(batch.variantId, {
      percent,
      unitPricePaise: applyMarkdown(list, percent),
      expiresAt: batch.expiresAt,
    });
  }
  for (const [id, m] of map) if (m.percent === 0) map.delete(id);
  return map;
}

export type Allocation = {
  lineIndex: number;
  batchId: string;
  quantity: number;
};
export type AllocateResult =
  | { ok: true; allocations: Allocation[] }
  | { ok: false; available: Map<string, number> };

/**
 * Takes stock for order lines, FEFO, race-safe: the packs and their batches are locked (in one
 * global order, so two orders can't deadlock) before anything is read. Short → nothing changes.
 */
export async function allocateStock(
  tx: Tx,
  lines: { variantId: string; quantity: number }[],
  now: Date,
): Promise<AllocateResult> {
  const ids = [...new Set(lines.map((l) => l.variantId))].sort();
  const variants = await tx.$queryRaw<{ id: string; stock: number }[]>`
    SELECT "id", "stock" FROM "product_variant"
    WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
  const batches = await tx.$queryRaw<BatchRow[]>`
    SELECT "id", "variant_id" AS "variantId", "quantity", "expires_at" AS "expiresAt"
    FROM "stock_batch" WHERE "variant_id" IN (${Prisma.join(ids)})
    ORDER BY "variant_id", "expires_at", "id" FOR UPDATE`;

  const stock = new Map(variants.map((v) => [v.id, v.stock]));
  const usable = new Map<string, BatchRow[]>();
  const unbatched = new Map<string, number>();
  const available = new Map<string, number>();
  for (const id of ids) {
    const own = batches.filter((b) => b.variantId === id);
    const inBatches = own.reduce((s, b) => s + b.quantity, 0);
    const fresh = own.filter((b) => b.expiresAt > now && b.quantity > 0);
    const rest = Math.max(0, (stock.get(id) ?? 0) - inBatches);
    usable.set(
      id,
      fresh.map((b) => ({ ...b })),
    );
    unbatched.set(id, rest);
    available.set(id, fresh.reduce((s, b) => s + b.quantity, 0) + rest);
  }
  const needed = new Map<string, number>();
  for (const l of lines)
    needed.set(l.variantId, (needed.get(l.variantId) ?? 0) + l.quantity);
  if ([...needed].some(([id, qty]) => qty > (available.get(id) ?? 0)))
    return { ok: false, available };

  const allocations: Allocation[] = [];
  lines.forEach((line, lineIndex) => {
    let left = line.quantity;
    for (const batch of usable.get(line.variantId) ?? []) {
      if (left === 0) break;
      const take = Math.min(left, batch.quantity);
      if (take === 0) continue;
      batch.quantity -= take;
      left -= take;
      allocations.push({ lineIndex, batchId: batch.id, quantity: take });
    }
    // Whatever is left comes from the unbatched remainder (checked above).
    unbatched.set(line.variantId, (unbatched.get(line.variantId) ?? 0) - left);
  });

  const perBatch = new Map<string, number>();
  for (const a of allocations)
    perBatch.set(a.batchId, (perBatch.get(a.batchId) ?? 0) + a.quantity);
  for (const [batchId, qty] of perBatch)
    await tx.$executeRaw`
      UPDATE "stock_batch" SET "quantity" = "quantity" - ${qty}::int
      WHERE "id" = ${batchId} AND "quantity" >= ${qty}::int`;
  const values = Prisma.join(
    [...needed].map(([id, qty]) => Prisma.sql`(${id}, ${qty}::int)`),
  );
  const updated = await tx.$queryRaw<{ id: string }[]>`
    UPDATE "product_variant" AS v SET "stock" = v."stock" - x.qty
    FROM (VALUES ${values}) AS x(id, qty)
    WHERE v."id" = x.id AND v."stock" >= x.qty
    RETURNING v."id"`;
  // Can't happen with the rows locked; the DB CHECKs are the backstop either way.
  if (updated.length !== needed.size)
    throw new Error("stock changed under lock");
  return { ok: true, allocations };
}

/** Links an order's lines to the batches their units came from. */
export async function recordAllocations(
  tx: Tx,
  orderItemIds: string[],
  allocations: Allocation[],
): Promise<void> {
  const data = allocations.flatMap((a) => {
    const orderItemId = orderItemIds[a.lineIndex];
    return orderItemId
      ? [{ orderItemId, batchId: a.batchId, quantity: a.quantity }]
      : [];
  });
  if (data.length > 0) await tx.orderItemBatch.createMany({ data });
}

/**
 * Puts a cancelled order's units back: into the exact batches they came from (the rest into the
 * unbatched remainder) and onto the exact packs' totals. Returns the product slugs touched.
 */
export async function restoreOrderStock(
  tx: Tx,
  orderId: string,
): Promise<string[]> {
  const items = await tx.orderItem.findMany({
    where: { orderId, variantId: { not: null } },
    select: {
      variantId: true,
      quantity: true,
      allocations: { select: { batchId: true, quantity: true } },
      variant: { select: { product: { select: { slug: true } } } },
    },
  });
  // Same lock order as allocateStock (packs, then batches), so a cancel can't deadlock a checkout.
  const ids = [
    ...new Set(items.flatMap((i) => (i.variantId ? [i.variantId] : []))),
  ].sort();
  if (ids.length > 0)
    await tx.$queryRaw`SELECT "id" FROM "product_variant"
      WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
  const slugs = new Set<string>();
  for (const item of items) {
    if (!item.variantId) continue;
    for (const a of item.allocations)
      await tx.stockBatch.update({
        where: { id: a.batchId },
        data: { quantity: { increment: a.quantity } },
      });
    await tx.productVariant.update({
      where: { id: item.variantId },
      data: { stock: { increment: item.quantity } },
    });
    if (item.variant) slugs.add(item.variant.product.slug);
  }
  return [...slugs];
}

export type WriteOff = {
  batchId: string;
  variantId: string;
  quantity: number;
  slug: string;
};

/** The daily cron: sets aside the units of every expired batch (rows are never deleted). */
export async function writeOffExpired(now: Date): Promise<WriteOff[]> {
  const expired = await db.stockBatch.findMany({
    where: { expiresAt: { lte: now }, quantity: { gt: 0 } },
    select: {
      id: true,
      variantId: true,
      variant: { select: { product: { select: { slug: true } } } },
    },
    take: 500,
  });
  const done: WriteOff[] = [];
  for (const batch of expired) {
    const quantity = await db.$transaction(async (tx) => {
      // Pack first, then batch: the same lock order as allocateStock.
      await tx.$queryRaw`SELECT "id" FROM "product_variant"
        WHERE "id" = ${batch.variantId} FOR UPDATE`;
      const rows = await tx.$queryRaw<{ quantity: number }[]>`
        SELECT "quantity" FROM "stock_batch" WHERE "id" = ${batch.id} FOR UPDATE`;
      const qty = rows[0]?.quantity ?? 0;
      if (qty === 0) return 0;
      await tx.stockBatch.update({
        where: { id: batch.id },
        data: {
          quantity: 0,
          writtenOffQuantity: { increment: qty },
          writtenOffAt: now,
        },
      });
      await tx.$executeRaw`
        UPDATE "product_variant" SET "stock" = GREATEST("stock" - ${qty}::int, 0)
        WHERE "id" = ${batch.variantId}`;
      return qty;
    });
    if (quantity > 0) {
      done.push({
        batchId: batch.id,
        variantId: batch.variantId,
        quantity,
        slug: batch.variant.product.slug,
      });
      console.info("expired batch written off", batch.id, quantity);
    }
  }
  return done;
}

/** Admin: a new batch for one pack; the pack's total stock grows in the same transaction. */
export async function addBatch(
  productId: string,
  input: { sizeGrams: 100 | 250; quantity: number; expiresAt: Date },
): Promise<{ slug: string } | null> {
  return db.$transaction(async (tx) => {
    const variant = await tx.productVariant.findUnique({
      where: { productId_sizeGrams: { productId, sizeGrams: input.sizeGrams } },
      select: { id: true, product: { select: { slug: true } } },
    });
    if (!variant) return null;
    await tx.stockBatch.create({
      data: {
        variantId: variant.id,
        quantity: input.quantity,
        expiresAt: input.expiresAt,
      },
    });
    await tx.productVariant.update({
      where: { id: variant.id },
      data: { stock: { increment: input.quantity } },
    });
    return { slug: variant.product.slug };
  });
}

export type ExpiryRow = {
  batchId: string;
  productId: string;
  productName: string;
  sizeGrams: number;
  quantity: number;
  expiresAt: Date;
  pricePaise: number;
  valueAtRiskPaise: number;
};

/** Batches with units that expire within `days` (expired ones not yet written off included). */
export async function listExpiringBatches(
  now: Date,
  days = 90,
): Promise<ExpiryRow[]> {
  const rows = await db.stockBatch.findMany({
    where: {
      quantity: { gt: 0 },
      expiresAt: { lte: new Date(now.getTime() + days * DAY_MS) },
    },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    take: 500,
    select: {
      id: true,
      quantity: true,
      expiresAt: true,
      variant: {
        select: {
          sizeGrams: true,
          pricePaise: true,
          product: { select: { id: true, name: true } },
        },
      },
    },
  });
  return rows.map((b) => ({
    batchId: b.id,
    productId: b.variant.product.id,
    productName: b.variant.product.name,
    sizeGrams: b.variant.sizeGrams,
    quantity: b.quantity,
    expiresAt: b.expiresAt,
    pricePaise: b.variant.pricePaise,
    valueAtRiskPaise: b.quantity * b.variant.pricePaise,
  }));
}

/** Units of a pack held in batches (expired included), for the admin stock-edit rule. */
export async function unitsInBatches(
  client: Client,
  variantId: string,
): Promise<number> {
  const sum = await client.stockBatch.aggregate({
    where: { variantId },
    _sum: { quantity: true },
  });
  return sum._sum.quantity ?? 0;
}
