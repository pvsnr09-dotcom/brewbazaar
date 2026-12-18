/**
 * Order tracking (Phase 9.3). Zod-free so client components may import it. A PAID order moves
 * forward one step at a time along FULFILMENT_FLOW; it can be cancelled only while PLACED, and a
 * cancelled order never moves again.
 */

export const FULFILMENT_FLOW = [
  "PLACED",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export const FULFILMENT_STATUSES = [...FULFILMENT_FLOW, "CANCELLED"] as const;
export type FulfilmentValue = (typeof FULFILMENT_STATUSES)[number];

const LABELS: Record<FulfilmentValue, string> = {
  PLACED: "Placed",
  PACKED: "Packed",
  SHIPPED: "Shipped",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export function fulfilmentLabel(status: FulfilmentValue): string {
  return LABELS[status];
}

/** The only status an order may move to next, or null (delivered or cancelled). */
export function nextFulfilment(
  status: FulfilmentValue,
): FulfilmentValue | null {
  if (status === "CANCELLED") return null;
  const index = FULFILMENT_FLOW.indexOf(status);
  return FULFILMENT_FLOW[index + 1] ?? null;
}

/** The status an order must be in to move to `next` (null: `next` is never a forward step). */
export function previousFulfilment(
  next: FulfilmentValue,
): FulfilmentValue | null {
  if (next === "CANCELLED" || next === "PLACED") return null;
  return FULFILMENT_FLOW[FULFILMENT_FLOW.indexOf(next) - 1] ?? null;
}

export function canCancel(status: FulfilmentValue): boolean {
  return status === "PLACED";
}
