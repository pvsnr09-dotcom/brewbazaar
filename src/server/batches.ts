import type { Prisma } from "@prisma/client";
import type { db } from "@/lib/db";

type Client = Prisma.TransactionClient | typeof db;

export type Markdown = {
  percent: number;
  unitPricePaise: number;
  expiresAt: Date;
};

/** Expiry markdown per pack (Phase 10.1). No batches yet: nothing is marked down. */
export async function markdownsFor(
  _client: Client,
  _variantIds: string[],
  _now: Date,
): Promise<Map<string, Markdown>> {
  return new Map();
}

/**
 * Puts a cancelled order's quantities back on the exact packs it took them from. Returns the
 * product slugs whose stock changed (for cache expiry). Runs inside the cancel transaction.
 */
export async function restoreOrderStock(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<string[]> {
  const items = await tx.orderItem.findMany({
    where: { orderId, variantId: { not: null } },
    select: {
      variantId: true,
      quantity: true,
      variant: { select: { product: { select: { slug: true } } } },
    },
  });
  const slugs = new Set<string>();
  for (const item of items) {
    if (!item.variantId) continue;
    await tx.productVariant.update({
      where: { id: item.variantId },
      data: { stock: { increment: item.quantity } },
    });
    if (item.variant) slugs.add(item.variant.product.slug);
  }
  return [...slugs];
}
