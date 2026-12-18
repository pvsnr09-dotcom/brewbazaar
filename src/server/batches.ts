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
