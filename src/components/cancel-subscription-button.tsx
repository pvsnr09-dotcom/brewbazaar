"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { readErrorMessage } from "@/lib/cart-events";
import { useHydrated } from "@/lib/use-hydrated";

/** POST /api/subscriptions/[id]/cancel; the server checks the subscription is the user's own. */
export function CancelSubscriptionButton({
  subscriptionId,
  productName,
}: {
  subscriptionId: string;
  productName: string;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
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
    <div className="text-right">
      <button
        type="button"
        onClick={() => void cancel()}
        disabled={busy || !hydrated}
        data-testid="subscription-cancel"
        aria-label={`Cancel the ${productName} subscription`}
        className="min-h-11 rounded-full border border-coffee px-4 text-sm font-semibold text-coffee hover:bg-coffee/10 focus-visible:outline-2 focus-visible:outline-brown disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Cancelling…" : "Cancel"}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-sm text-coffee">
          {error}
        </p>
      )}
    </div>
  );
}
