import { type OrderStatusValue, orderStatusLabel } from "@/lib/labels";

const TONES: Record<OrderStatusValue, string> = {
  PAID: "bg-tea/15 text-tea",
  FAILED: "bg-coffee/15 text-coffee",
  CANCELLED: "bg-cream-deep text-brown-muted",
};

export function OrderStatusBadge({ status }: { status: OrderStatusValue }) {
  return (
    <span
      data-testid="order-status"
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[status]}`}
    >
      {orderStatusLabel(status)}
    </span>
  );
}
