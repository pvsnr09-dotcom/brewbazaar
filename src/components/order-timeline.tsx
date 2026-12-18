import { formatOrderDate } from "@/lib/labels";
import {
  FULFILMENT_FLOW,
  type FulfilmentValue,
  fulfilmentLabel,
} from "@/lib/fulfilment";

/** The order's tracking steps with the date each was reached (cancelled orders end there). */
export function OrderTimeline({
  current,
  events,
}: {
  current: FulfilmentValue;
  events: { status: FulfilmentValue; at: Date }[];
}) {
  const reached = new Map<FulfilmentValue, Date>();
  for (const e of events)
    if (!reached.has(e.status)) reached.set(e.status, e.at);
  const steps: FulfilmentValue[] =
    current === "CANCELLED"
      ? [...FULFILMENT_FLOW.filter((s) => reached.has(s)), "CANCELLED"]
      : [...FULFILMENT_FLOW];
  return (
    <ol data-testid="order-timeline" className="space-y-3">
      {steps.map((status) => {
        const at = reached.get(status);
        const done = at !== undefined;
        return (
          <li
            key={status}
            data-testid="timeline-step"
            data-status={status}
            data-done={done ? "true" : "false"}
            aria-current={status === current ? "step" : undefined}
            className="flex items-baseline gap-3"
          >
            <span
              aria-hidden="true"
              className={`inline-block size-3 shrink-0 rounded-full ${done ? "bg-brown" : "border border-brown-muted"}`}
            />
            <span className={done ? "font-semibold" : "text-brown-muted"}>
              {fulfilmentLabel(status)}
            </span>
            <span className="text-sm text-brown-muted">
              {at ? formatOrderDate(at) : "Not yet"}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
