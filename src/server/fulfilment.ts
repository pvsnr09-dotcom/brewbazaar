import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  canCancel,
  type FulfilmentValue,
  previousFulfilment,
} from "@/lib/fulfilment";
import { isOrderId } from "@/server/orders";
import { restoreOrderStock } from "@/server/batches";

/**
 * Order tracking (Phase 9.3). The payment status (PAID/FAILED) never changes here.
 * - advanceOrder: ADMIN only (callers check), forward one step, conditional UPDATE so a double
 *   click or two admins can't skip a step.
 * - cancelOrder: the owner only, while PLACED; restores stock to the exact packs (and batches) in
 *   the same transaction. Cancelling twice changes nothing.
 */

type Tx = Prisma.TransactionClient;

export type AdvanceResult =
  | { ok: true; status: FulfilmentValue }
  | { ok: false; status: 404; error: "not_found" }
  | {
      ok: false;
      status: 409;
      error: "invalid_transition";
      current: FulfilmentValue;
    };

export async function advanceOrder(
  adminId: string,
  orderId: string,
  next: FulfilmentValue,
): Promise<AdvanceResult> {
  if (!isOrderId(orderId))
    return { ok: false, status: 404, error: "not_found" };
  const from = previousFulfilment(next);
  return db.$transaction(async (tx) => {
    const moved =
      from === null
        ? { count: 0 }
        : await tx.order.updateMany({
            where: { id: orderId, status: "PAID", fulfilmentStatus: from },
            data: { fulfilmentStatus: next },
          });
    if (moved.count === 1) {
      await tx.orderStatusEvent.create({
        data: { orderId, status: next, byUserId: adminId },
      });
      return { ok: true as const, status: next };
    }
    const current = await tx.order.findUnique({
      where: { id: orderId },
      select: { fulfilmentStatus: true },
    });
    if (!current)
      return {
        ok: false as const,
        status: 404 as const,
        error: "not_found" as const,
      };
    return {
      ok: false as const,
      status: 409 as const,
      error: "invalid_transition" as const,
      current: current.fulfilmentStatus,
    };
  });
}

export async function setTracking(
  orderId: string,
  data: { courierName: string | null; trackingNumber: string | null },
): Promise<boolean> {
  if (!isOrderId(orderId)) return false;
  const { count } = await db.order.updateMany({
    where: { id: orderId, status: "PAID" },
    data,
  });
  return count === 1;
}

export type CancelResult =
  | { ok: true; changed: boolean; slugs: string[] }
  | { ok: false; status: 404; error: "not_found" }
  | { ok: false; status: 409; error: "not_cancellable"; message: string };

export async function cancelOrder(
  userId: string,
  orderId: string,
): Promise<CancelResult> {
  if (!isOrderId(orderId))
    return { ok: false, status: 404, error: "not_found" };
  return db.$transaction(async (tx: Tx) => {
    // Lock the order: two cancels run one after the other, and the second sees CANCELLED.
    const rows = await tx.$queryRaw<
      { status: string; fulfilment_status: FulfilmentValue }[]
    >`SELECT "status", "fulfilment_status" FROM "order"
      WHERE "id" = ${orderId} AND "user_id" = ${userId} FOR UPDATE`;
    const order = rows[0];
    if (!order)
      return {
        ok: false as const,
        status: 404 as const,
        error: "not_found" as const,
      };
    if (order.fulfilment_status === "CANCELLED")
      return { ok: true as const, changed: false, slugs: [] };
    if (order.status !== "PAID" || !canCancel(order.fulfilment_status))
      return {
        ok: false as const,
        status: 409 as const,
        error: "not_cancellable" as const,
        message:
          order.status !== "PAID"
            ? "Only a paid order can be cancelled."
            : "This order has already been packed, so it can't be cancelled.",
      };
    await tx.order.update({
      where: { id: orderId },
      data: { fulfilmentStatus: "CANCELLED" },
    });
    await tx.orderStatusEvent.create({
      data: { orderId, status: "CANCELLED", byUserId: userId },
    });
    const slugs = await restoreOrderStock(tx, orderId);
    return { ok: true as const, changed: true, slugs };
  });
}

export type TimelineEvent = { status: FulfilmentValue; at: Date };

export async function getTimeline(orderId: string): Promise<TimelineEvent[]> {
  return db.orderStatusEvent.findMany({
    where: { orderId },
    orderBy: [{ at: "asc" }, { id: "asc" }],
    select: { status: true, at: true },
  });
}
