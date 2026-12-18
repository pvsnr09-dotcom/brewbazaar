"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useHydrated } from "@/lib/use-hydrated";

/** Hide or show a product in the shop (POST /api/admin/products/<id>/visibility). */
export function VisibilityToggle({
  productId,
  productName,
  isActive,
}: {
  productId: string;
  productName: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // Before hydration a click would do nothing; keep the button disabled until it works.
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/products/${productId}/visibility`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ active: !isActive }),
        },
      );
      if (!response.ok) throw new Error(String(response.status));
      router.refresh();
    } catch {
      setError("Couldn't update. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={busy || !hydrated}
        aria-label={`${isActive ? "Hide" : "Show"} ${productName}`}
        data-testid="toggle-visibility"
        className="min-h-11 rounded-full border border-line bg-white px-4 text-sm font-medium hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown disabled:opacity-60"
      >
        {busy ? "Saving…" : isActive ? "Hide" : "Show"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-coffee">
          {error}
        </span>
      )}
    </span>
  );
}
