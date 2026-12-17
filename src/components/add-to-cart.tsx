"use client";

import { useState } from "react";
import { type Pack, PackSelector } from "@/components/pack-selector";
import type { ProductTypeValue } from "@/lib/labels";

type Props = { slug: string; productType: ProductTypeValue; packs: Pack[] };

/** Phase 3: the selection works; the cart itself is wired up in Phase 4. */
export function AddToCart({ productType, packs }: Props) {
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <PackSelector
        productType={productType}
        packs={packs}
        onAdd={(pack) =>
          setMessage(
            `${pack.sizeGrams} g selected. The cart arrives in Phase 4.`,
          )
        }
      />
      {message && (
        <p
          role="status"
          data-testid="cart-message"
          className="text-sm text-brown-muted"
        >
          {message}
        </p>
      )}
    </div>
  );
}
