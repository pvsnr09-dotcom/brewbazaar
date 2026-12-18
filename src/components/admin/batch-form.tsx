"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useHydrated } from "@/lib/use-hydrated";

const INPUT =
  "mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown";

/** Adds an expiry batch (quantity + expiry date) to one pack of the product. */
export function BatchForm({ productId }: { productId: string }) {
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
        `/api/admin/products/${encodeURIComponent(productId)}/batches`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sizeGrams: String(data.get("sizeGrams") ?? ""),
            quantity: String(data.get("quantity") ?? ""),
            expiresOn: String(data.get("expiresOn") ?? ""),
          }),
        },
      );
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) {
        form.reset();
        setMessage("Batch added; the pack's stock went up by its quantity.");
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
      } else setMessage("Couldn't add the batch. Try again.");
    } catch {
      setMessage("Couldn't reach the server. Try again.");
    }
    setBusy(false);
  }

  const field = (name: string, label: string, input: React.ReactNode) => (
    <div>
      <label htmlFor={`batch-${name}`} className="block text-sm font-medium">
        {label}
      </label>
      {input}
      {errors[name] && (
        <p id={`batch-${name}-error`} className="mt-1 text-sm text-coffee">
          {errors[name]}
        </p>
      )}
    </div>
  );

  return (
    <form
      noValidate
      aria-label="Add an expiry batch"
      data-testid="batch-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save(event.currentTarget);
      }}
      className="grid gap-4 sm:grid-cols-4 sm:items-end"
    >
      {field(
        "sizeGrams",
        "Pack",
        <select
          id="batch-sizeGrams"
          name="sizeGrams"
          className={INPUT}
          data-testid="batch-size"
        >
          <option value="100">100 g</option>
          <option value="250">250 g</option>
        </select>,
      )}
      {field(
        "quantity",
        "Quantity (packs)",
        <input
          id="batch-quantity"
          name="quantity"
          inputMode="numeric"
          readOnly={!hydrated}
          aria-invalid={errors.quantity ? true : undefined}
          aria-describedby={
            errors.quantity ? "batch-quantity-error" : undefined
          }
          data-testid="batch-quantity"
          className={INPUT}
        />,
      )}
      {field(
        "expiresOn",
        "Best before",
        <input
          id="batch-expiresOn"
          name="expiresOn"
          type="date"
          readOnly={!hydrated}
          aria-invalid={errors.expiresOn ? true : undefined}
          aria-describedby={
            errors.expiresOn ? "batch-expiresOn-error" : undefined
          }
          data-testid="batch-expires"
          className={INPUT}
        />,
      )}
      <button
        type="submit"
        disabled={busy || !hydrated}
        data-testid="batch-save"
        className="min-h-11 rounded-full bg-brown px-5 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Adding…" : "Add batch"}
      </button>
      {message && (
        <p role="status" className="text-sm sm:col-span-4">
          {message}
        </p>
      )}
    </form>
  );
}
