"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notifyCartChanged, readErrorMessage } from "@/lib/cart-events";
import { useHydrated } from "@/lib/use-hydrated";

type Props = {
  itemId: string;
  quantity: number;
  /** Available stock: the most this line can hold. */
  max: number;
  productLabel: string;
};

/** Quantity (1..stock) and Remove for one cart line. The server re-checks both. */
export function CartLineControls({
  itemId,
  quantity,
  max,
  productLabel,
}: Props) {
  const router = useRouter();
  const [value, setValue] = useState(String(quantity));
  const [busy, setBusy] = useState(false);
  // Before hydration these controls would do nothing (or submit natively); wait until they work.
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const inputId = `qty-${itemId}`;

  async function send(method: "PATCH" | "DELETE", body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/cart/items/${itemId}`, {
        method,
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!response.ok) {
        const json: unknown = await response.json().catch(() => null);
        setError(readErrorMessage(json, "That didn't work. Try again."));
        return;
      }
      notifyCartChanged();
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send("PATCH", { quantity: Number(value) });
        }}
      >
        <div>
          <label htmlFor={inputId} className="block text-xs text-brown-muted">
            Quantity
          </label>
          <input
            id={inputId}
            type="number"
            min={1}
            max={Math.max(1, max)}
            step={1}
            required
            value={value}
            readOnly={!hydrated}
            onChange={(event) => setValue(event.target.value)}
            data-testid="line-quantity"
            className="mt-0.5 min-h-11 w-20 rounded-lg border border-line bg-white px-2 py-1 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown"
          />
        </div>
        <button
          type="submit"
          disabled={busy || !hydrated || value === String(quantity)}
          data-testid="line-update"
          className="min-h-11 rounded-full border border-brown px-4 text-sm font-medium hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown disabled:cursor-not-allowed disabled:opacity-50"
        >
          Update
        </button>
        <button
          type="button"
          disabled={busy || !hydrated}
          onClick={() => void send("DELETE")}
          data-testid="line-remove"
          aria-label={`Remove ${productLabel}`}
          className="min-h-11 rounded-full px-4 text-sm font-medium text-brown-muted underline underline-offset-4 hover:text-brown focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown disabled:opacity-50"
        >
          Remove
        </button>
      </form>
      {error && (
        <p
          role="alert"
          className="text-sm text-coffee"
          data-testid="line-error"
        >
          {error}
        </p>
      )}
    </div>
  );
}
