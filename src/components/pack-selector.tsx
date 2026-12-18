"use client";

import { useState } from "react";
import { stockState } from "@/lib/brew";
import {
  GRIND_VALUES,
  type GrindValue,
  grindLabel,
  type ProductTypeValue,
} from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { useHydrated } from "@/lib/use-hydrated";

export type Pack = {
  id: string;
  sizeGrams: number;
  pricePaise: number;
  stock: number;
  markdown?: { listPricePaise: number; percent: number; bestBefore: string };
};

function bestBeforeMonth(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

type Props = {
  productType: ProductTypeValue;
  packs: Pack[];
  /** Called with the chosen pack and grind (null for tea) when "Add to cart" is pressed. */
  onAdd?: (pack: Pack, grind: GrindValue | null) => void;
  busy?: boolean;
  /** Preselect this pack size if it's in stock (e.g. restored after logging in). */
  initialSizeGrams?: number;
  /** Preselect this grind (coffee only). There is no default otherwise. */
  initialGrind?: GrindValue;
};

const TONE = {
  in: "text-tea",
  low: "text-coffee",
  out: "text-brown-muted",
} as const;

/** The requested size if in stock, else 100 g if in stock, else the first pack in stock. */
function defaultPack(packs: Pack[], preferred?: number): Pack | null {
  return (
    packs.find((p) => p.sizeGrams === preferred && p.stock > 0) ??
    packs.find((p) => p.sizeGrams === 100 && p.stock > 0) ??
    packs.find((p) => p.stock > 0) ??
    null
  );
}

export function PackSelector({
  productType,
  packs,
  onAdd,
  busy = false,
  initialSizeGrams,
  initialGrind,
}: Props) {
  const [packId, setPackId] = useState<string | null>(
    defaultPack(packs, initialSizeGrams)?.id ?? null,
  );
  const [grind, setGrind] = useState<GrindValue | null>(
    productType === "COFFEE" ? (initialGrind ?? null) : null,
  );

  const selected = packs.find((p) => p.id === packId) ?? null;
  const shown = selected ?? packs[0];
  const soldOut = packs.every((p) => p.stock <= 0);
  const needsGrind = productType === "COFFEE" && grind === null;
  // Before hydration a click would do nothing; the button waits until it works.
  const hydrated = useHydrated();
  const canAdd =
    hydrated && !busy && selected !== null && selected.stock > 0 && !needsGrind;

  return (
    <div className="space-y-5" data-testid="pack-selector">
      <fieldset>
        <legend className="text-sm font-semibold">Pack size</legend>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {packs.map((pack) => {
            const state = stockState(pack.stock);
            return (
              <label
                key={pack.id}
                data-testid={`pack-option-${pack.sizeGrams}`}
                className="flex cursor-pointer flex-col rounded-xl border border-line bg-white/60 p-3 has-checked:border-brown has-checked:ring-2 has-checked:ring-brown has-focus-visible:outline-2 has-focus-visible:outline-brown has-disabled:cursor-not-allowed has-disabled:opacity-60"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <input
                    type="radio"
                    name="pack"
                    value={pack.id}
                    checked={packId === pack.id}
                    disabled={pack.stock <= 0}
                    onChange={() => setPackId(pack.id)}
                    className="size-4 accent-brown"
                  />
                  {pack.sizeGrams} g
                </span>
                <span className="mt-1 text-sm">
                  {formatPrice(pack.pricePaise)}
                </span>
                <span className={`text-xs font-medium ${TONE[state.tone]}`}>
                  {state.label}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {shown && (
        <div aria-live="polite">
          {shown.markdown && (
            <p
              data-testid="best-before-badge"
              className="mb-1 inline-block rounded-full bg-coffee/10 px-3 py-1 text-xs font-semibold text-coffee"
            >
              Best before soon · {shown.markdown.percent}% off · best before{" "}
              {bestBeforeMonth(shown.markdown.bestBefore)}
            </p>
          )}
          <p
            className="font-display text-3xl font-semibold"
            data-testid="product-price"
          >
            {formatPrice(shown.pricePaise)}
            {shown.markdown && (
              <s
                className="ml-3 text-lg font-normal text-brown-muted"
                data-testid="product-list-price"
              >
                <span className="sr-only">was </span>
                {formatPrice(shown.markdown.listPricePaise)}
              </s>
            )}
          </p>
          <p
            className={`text-sm font-medium ${TONE[stockState(shown.stock).tone]}`}
            data-testid="stock-state"
          >
            {shown.sizeGrams} g · {stockState(shown.stock).label}
          </p>
        </div>
      )}

      {productType === "COFFEE" && (
        <fieldset data-testid="grind-selector">
          <legend className="text-sm font-semibold">Grind</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {GRIND_VALUES.map((value) => (
              <label
                key={value}
                data-testid={`grind-option-${value}`}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-white/60 px-4 text-sm has-checked:border-brown has-checked:ring-2 has-checked:ring-brown has-focus-visible:outline-2 has-focus-visible:outline-brown"
              >
                <input
                  type="radio"
                  name="grind"
                  value={value}
                  checked={grind === value}
                  onChange={() => setGrind(value)}
                  className="size-4 accent-brown"
                />
                {grindLabel(value)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {needsGrind && !soldOut && (
        <p
          id="grind-hint"
          data-testid="grind-hint"
          className="text-sm text-coffee"
        >
          Choose a grind to add this coffee to your cart.
        </p>
      )}

      <button
        type="button"
        disabled={!canAdd}
        aria-describedby={needsGrind && !soldOut ? "grind-hint" : undefined}
        onClick={() =>
          selected && onAdd?.(selected, productType === "COFFEE" ? grind : null)
        }
        data-testid="add-to-cart"
        className="w-full rounded-full bg-brown px-6 py-3 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown disabled:cursor-not-allowed disabled:opacity-50"
      >
        {soldOut ? "Sold out" : busy ? "Adding…" : "Add to cart"}
      </button>
    </div>
  );
}
