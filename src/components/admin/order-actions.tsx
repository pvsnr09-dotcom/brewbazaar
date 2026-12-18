"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { readErrorMessage } from "@/lib/cart-events";
import {
  type FulfilmentValue,
  fulfilmentLabel,
  nextFulfilment,
} from "@/lib/fulfilment";
import { useHydrated } from "@/lib/use-hydrated";

const BUTTON =
  "min-h-11 rounded-full bg-brown px-5 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown disabled:cursor-not-allowed disabled:opacity-60";
const INPUT =
  "mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown";

/** "Move to <next status>": one step forward only; the server re-checks the step. */
export function AdvanceOrderButton({
  orderId,
  current,
}: {
  orderId: string;
  current: FulfilmentValue;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = nextFulfilment(current);
  if (!next) return null;

  async function advance() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ next }),
        },
      );
      if (response.ok) {
        router.refresh();
      } else {
        const body: unknown = await response.json().catch(() => null);
        setError(readErrorMessage(body, "Couldn't change the status."));
      }
    } catch {
      setError("Couldn't reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void advance()}
        disabled={busy || !hydrated}
        data-testid="order-advance"
        className={BUTTON}
      >
        {busy ? "Saving…" : `Move to “${fulfilmentLabel(next)}”`}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-coffee">
          {error}
        </p>
      )}
    </div>
  );
}

/** Courier name and tracking number (PATCH /api/admin/orders/[id]). */
export function TrackingForm({
  orderId,
  courierName,
  trackingNumber,
}: {
  orderId: string;
  courierName: string | null;
  trackingNumber: string | null;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function save(form: HTMLFormElement) {
    const data = new FormData(form);
    setBusy(true);
    setMessage(null);
    setErrors({});
    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderId)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            courierName: String(data.get("courierName") ?? ""),
            trackingNumber: String(data.get("trackingNumber") ?? ""),
          }),
        },
      );
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) {
        setMessage("Saved.");
        router.refresh();
      } else if (
        body &&
        typeof body === "object" &&
        "fieldErrors" in body &&
        body.fieldErrors &&
        typeof body.fieldErrors === "object"
      ) {
        const next: Record<string, string> = {};
        for (const [k, v] of Object.entries(body.fieldErrors))
          if (typeof v === "string") next[k] = v;
        setErrors(next);
      } else setMessage("Couldn't save. Try again.");
    } catch {
      setMessage("Couldn't reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <form
      noValidate
      aria-label="Courier details"
      data-testid="tracking-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save(event.currentTarget);
      }}
      className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
    >
      {(
        [
          ["courierName", "Courier", courierName],
          ["trackingNumber", "Tracking number", trackingNumber],
        ] as const
      ).map(([name, label, value]) => (
        <div key={name}>
          <label
            htmlFor={`order-${name}`}
            className="block text-sm font-medium"
          >
            {label}
          </label>
          <input
            id={`order-${name}`}
            name={name}
            defaultValue={value ?? ""}
            readOnly={!hydrated}
            aria-invalid={errors[name] ? true : undefined}
            aria-describedby={errors[name] ? `order-${name}-error` : undefined}
            data-testid={`order-${name}`}
            className={INPUT}
          />
          {errors[name] && (
            <p id={`order-${name}-error`} className="mt-1 text-sm text-coffee">
              {errors[name]}
            </p>
          )}
        </div>
      ))}
      <button
        type="submit"
        disabled={busy || !hydrated}
        data-testid="tracking-save"
        className={BUTTON}
      >
        {busy ? "Saving…" : "Save"}
      </button>
      {message && (
        <p role="status" className="text-sm sm:col-span-3">
          {message}
        </p>
      )}
    </form>
  );
}
