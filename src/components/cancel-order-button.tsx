"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { readErrorMessage } from "@/lib/cart-events";
import { useHydrated } from "@/lib/use-hydrated";

/** POST /api/orders/[id]/cancel; the server checks ownership and that the order is still PLACED. */
export function CancelOrderButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/orders/${encodeURIComponent(orderId)}/cancel`,
        { method: "POST" },
      );
      if (response.ok) {
        router.refresh();
        return;
      }
      const body: unknown = await response.json().catch(() => null);
      setError(readErrorMessage(body, "Couldn't cancel. Try again."));
    } catch {
      setError("Couldn't reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void cancel()}
        disabled={busy || !hydrated}
        data-testid="order-cancel"
        className="min-h-11 rounded-full border border-coffee px-5 font-semibold text-coffee hover:bg-coffee/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Cancelling…" : "Cancel order"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-coffee">
          {error}
        </p>
      )}
    </div>
  );
}
