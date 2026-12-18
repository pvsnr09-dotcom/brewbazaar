"use client";

import Link from "next/link";
import { useState } from "react";
import { type Pack, PackSelector } from "@/components/pack-selector";
import { loginPathFor } from "@/lib/auth-paths";
import { notifyCartChanged, readErrorMessage } from "@/lib/cart-events";
import {
  type GrindValue,
  grindLabel,
  type ProductTypeValue,
} from "@/lib/labels";

type Props = {
  slug: string;
  productType: ProductTypeValue;
  packs: Pack[];
  /** Restored after a logged-out visitor logs in (from ?size=&grind= on the product URL). */
  initialSizeGrams?: number;
  initialGrind?: GrindValue;
};

type Status = { tone: "ok" | "error"; text: string };

/**
 * Sends the chosen pack and grind to POST /api/cart/items. The server re-checks everything
 * (grind rule, stock, product visible) and takes the price from the database.
 * Logged out (401) → /login?next=<this product, with the chosen pack and grind>.
 */
export function AddToCart({
  slug,
  productType,
  packs,
  initialSizeGrams,
  initialGrind,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  async function add(pack: Pack, grind: GrindValue | null) {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/cart/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ variantId: pack.id, grind, quantity: 1 }),
      });
      if (response.status === 401) {
        const back = `/products/${slug}?size=${pack.sizeGrams}${grind ? `&grind=${grind}` : ""}`;
        window.location.assign(loginPathFor(back));
        return;
      }
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setStatus({
          tone: "error",
          text: readErrorMessage(
            body,
            "Couldn't add this to your cart. Try again.",
          ),
        });
        return;
      }
      notifyCartChanged();
      setStatus({
        tone: "ok",
        text: `Added ${pack.sizeGrams} g${grind ? ` · ${grindLabel(grind)}` : ""} to your cart.`,
      });
    } catch {
      setStatus({
        tone: "error",
        text: "Couldn't reach the server. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <PackSelector
        productType={productType}
        packs={packs}
        onAdd={add}
        busy={busy}
        initialSizeGrams={initialSizeGrams}
        initialGrind={initialGrind}
      />
      {status && (
        <p
          role={status.tone === "error" ? "alert" : "status"}
          data-testid="cart-message"
          className={`text-sm ${status.tone === "error" ? "text-coffee" : "text-tea"}`}
        >
          {status.text}{" "}
          {status.tone === "ok" && (
            <Link
              href="/cart"
              data-testid="view-cart"
              className="font-semibold underline underline-offset-4"
            >
              View cart
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
