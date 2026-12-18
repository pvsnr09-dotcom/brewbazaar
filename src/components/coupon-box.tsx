"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { readErrorMessage } from "@/lib/cart-events";
import { useHydrated } from "@/lib/use-hydrated";

/** Cart coupon box: type a code or click a chip; one coupon per order. */
export function CouponBox({
  applied,
  chips,
}: {
  applied: string | null;
  chips: { code: string; label: string }[];
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(method: "POST" | "DELETE", value?: string) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/cart/coupon", {
        method,
        headers: { "content-type": "application/json" },
        body: method === "POST" ? JSON.stringify({ code: value }) : undefined,
      });
      if (response.ok) {
        setCode("");
        router.refresh();
      } else {
        const body: unknown = await response.json().catch(() => null);
        setError(readErrorMessage(body, "This code isn't valid"));
      }
    } catch {
      setError("Couldn't reach the server. Try again.");
    }
    setBusy(false);
  }

  if (applied)
    return (
      <div
        className="flex items-center gap-3 text-sm"
        data-testid="coupon-applied"
      >
        <span>
          Coupon <span className="font-mono font-semibold">{applied}</span>{" "}
          applied
        </span>
        <button
          type="button"
          onClick={() => void send("DELETE")}
          disabled={busy || !hydrated}
          data-testid="coupon-remove"
          className="min-h-11 rounded-full border border-line px-4 font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-brown disabled:opacity-60"
        >
          Remove
        </button>
      </div>
    );

  return (
    <div className="w-full max-w-md text-sm">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void send("POST", code);
        }}
        className="flex items-end gap-2"
      >
        <div className="grow">
          <label htmlFor="coupon-code" className="block font-medium">
            Coupon code
          </label>
          <input
            id="coupon-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            readOnly={!hydrated}
            maxLength={20}
            autoCapitalize="characters"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "coupon-error" : undefined}
            data-testid="coupon-input"
            className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 uppercase focus-visible:outline-2 focus-visible:outline-brown"
          />
        </div>
        <button
          type="submit"
          disabled={busy || !hydrated || code.trim() === ""}
          data-testid="coupon-apply"
          className="min-h-11 rounded-full bg-brown px-5 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown disabled:opacity-60"
        >
          Apply
        </button>
      </form>
      {error && (
        <p
          id="coupon-error"
          role="alert"
          className="mt-1 text-coffee"
          data-testid="coupon-error"
        >
          {error}
        </p>
      )}
      {chips.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label="Offers">
          {chips.map((chip) => (
            <li key={chip.code}>
              <button
                type="button"
                onClick={() => void send("POST", chip.code)}
                disabled={busy || !hydrated}
                data-testid="coupon-chip"
                className="min-h-11 rounded-full border border-brown px-3 hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-brown disabled:opacity-60"
              >
                <span className="font-mono font-semibold">{chip.code}</span> ·{" "}
                {chip.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
