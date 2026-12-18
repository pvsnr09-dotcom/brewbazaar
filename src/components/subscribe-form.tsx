"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AddressFields } from "@/components/address-fields";
import { CardFields } from "@/components/card-fields";
import { loginPathFor } from "@/lib/auth-paths";
import { readErrorMessage } from "@/lib/cart-events";
import {
  GRIND_VALUES,
  type GrindValue,
  grindLabel,
  type ProductTypeValue,
} from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { MAX_SUBSCRIPTION_QUANTITY } from "@/lib/subscription-rules";
import { useHydrated } from "@/lib/use-hydrated";

export type SubscribePack = {
  id: string;
  sizeGrams: number;
  pricePaise: number;
  stock: number;
};

function readFieldErrors(body: unknown): Record<string, string> {
  if (body && typeof body === "object" && "fieldErrors" in body) {
    const { fieldErrors } = body;
    if (fieldErrors && typeof fieldErrors === "object") {
      const result: Record<string, string> = {};
      for (const [key, value] of Object.entries(fieldErrors))
        if (typeof value === "string") result[key] = value;
      return result;
    }
  }
  return {};
}

function readError(body: unknown): string | null {
  if (body && typeof body === "object" && "error" in body) {
    const { error } = body;
    return typeof error === "string" ? error : null;
  }
  return null;
}

/**
 * Pack, grind (coffee), quantity, delivery address and the test card. POST /api/subscriptions
 * applies the same pack, grind and stock rules as the cart, charges the test card and places the
 * first order at once. The price shown here is for display; the server re-reads it.
 */
export function SubscribeForm({
  slug,
  productType,
  packs,
  initialSizeGrams,
}: {
  slug: string;
  productType: ProductTypeValue;
  packs: SubscribePack[];
  initialSizeGrams?: number;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const inStock = packs.filter((p) => p.stock > 0);
  const [packId, setPackId] = useState<string | null>(
    (
      inStock.find((p) => p.sizeGrams === initialSizeGrams) ??
      inStock[0] ??
      null
    )?.id ?? null,
  );
  const [grind, setGrind] = useState<GrindValue | "">("");
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<{
    kind: "declined" | "error";
    text: string;
  } | null>(null);
  const submitting = useRef(false);

  const pack = packs.find((p) => p.id === packId) ?? null;
  const isCoffee = productType === "COFFEE";

  async function submit(form: HTMLFormElement) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setErrors({});
    setAlert(null);
    const data: Record<string, unknown> = Object.fromEntries(
      new FormData(form),
    );
    data.variantId = packId ?? "";
    data.grind = isCoffee && grind ? grind : null;
    data.quantity = quantity;
    try {
      const response = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      if (response.status === 401) {
        window.location.assign(loginPathFor(`/subscribe/${slug}`));
        return;
      }
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) {
        router.push("/account?subscribed=1");
        return; // keep the button disabled while /account loads
      }
      const error = readError(body);
      if (response.status === 402)
        setAlert({
          kind: "declined",
          text: readErrorMessage(body, "Your card was declined."),
        });
      else if (error === "invalid_input") {
        setErrors(readFieldErrors(body));
        setAlert({ kind: "error", text: "Check the highlighted fields." });
      } else
        setAlert({
          kind: "error",
          text: readErrorMessage(body, "Something went wrong. Try again."),
        });
    } catch {
      setAlert({
        kind: "error",
        text: "Couldn't reach the server. Try again.",
      });
    }
    submitting.current = false;
    setBusy(false);
  }

  if (inStock.length === 0)
    return (
      <p
        data-testid="subscribe-sold-out"
        className="rounded-2xl border border-line bg-white/60 p-6"
      >
        This product is sold out, so you can&apos;t start a subscription right
        now.
      </p>
    );

  return (
    <form
      method="post"
      noValidate
      data-testid="subscribe-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(event.currentTarget);
      }}
      className="space-y-8"
    >
      <fieldset className="space-y-4">
        <legend className="font-display text-xl font-semibold">
          Your monthly pack
        </legend>
        <div className="grid grid-cols-2 gap-3">
          {packs.map((option) => (
            <label
              key={option.id}
              data-testid={`subscribe-pack-${option.sizeGrams}`}
              className="flex min-h-11 cursor-pointer flex-col rounded-xl border border-line bg-white/60 p-3 has-checked:border-brown has-checked:ring-2 has-checked:ring-brown has-focus-visible:outline-2 has-focus-visible:outline-brown has-disabled:cursor-not-allowed has-disabled:opacity-60"
            >
              <span className="flex items-center gap-2 font-semibold">
                <input
                  type="radio"
                  name="pack"
                  value={option.id}
                  checked={packId === option.id}
                  disabled={option.stock <= 0}
                  onChange={() => setPackId(option.id)}
                  className="size-4 accent-brown"
                />
                {option.sizeGrams} g
              </span>
              <span className="mt-1 text-sm">
                {formatPrice(option.pricePaise)}
                {option.stock <= 0 && " · out of stock"}
              </span>
            </label>
          ))}
        </div>
        {errors.variantId && (
          <p className="text-sm text-coffee" role="alert">
            {errors.variantId}
          </p>
        )}

        {isCoffee && (
          <div>
            <label htmlFor="field-grind" className="block text-sm font-medium">
              Grind
            </label>
            <select
              id="field-grind"
              data-testid="subscribe-grind"
              value={grind}
              onChange={(event) =>
                setGrind(
                  GRIND_VALUES.find((v) => v === event.target.value) ?? "",
                )
              }
              aria-invalid={errors.grind ? true : undefined}
              aria-describedby={errors.grind ? "field-grind-error" : undefined}
              className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 focus-visible:outline-2 focus-visible:outline-brown"
            >
              <option value="">Choose a grind</option>
              {GRIND_VALUES.map((value) => (
                <option key={value} value={value}>
                  {grindLabel(value)}
                </option>
              ))}
            </select>
            {errors.grind && (
              <p
                id="field-grind-error"
                data-testid="subscribe-grind-error"
                className="mt-1 text-sm text-coffee"
              >
                {errors.grind}
              </p>
            )}
          </div>
        )}

        <div>
          <label htmlFor="field-quantity" className="block text-sm font-medium">
            Packs each month
          </label>
          <select
            id="field-quantity"
            data-testid="subscribe-quantity"
            value={quantity}
            onChange={(event) => setQuantity(Number(event.target.value))}
            className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 focus-visible:outline-2 focus-visible:outline-brown"
          >
            {Array.from(
              { length: MAX_SUBSCRIPTION_QUANTITY },
              (_, i) => i + 1,
            ).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        {pack && (
          <p data-testid="subscribe-total" className="font-semibold">
            {formatPrice(pack.pricePaise * quantity)} a month
          </p>
        )}
      </fieldset>

      <AddressFields errors={errors} testIdPrefix="subscribe" />
      <CardFields errors={errors} testIdPrefix="subscribe" />

      {alert && (
        <div
          role="alert"
          data-testid={
            alert.kind === "declined" ? "subscribe-declined" : "subscribe-error"
          }
          className="rounded-xl border border-coffee/40 bg-coffee/10 p-4 text-sm"
        >
          {alert.text}
        </div>
      )}

      <p className="text-sm text-brown-muted">
        Your first order is placed now. After that, the same order is placed on
        the same day each month until you cancel it on your account page.
      </p>

      <button
        type="submit"
        disabled={busy || !hydrated || !pack}
        data-testid="subscribe-submit"
        className="w-full rounded-full bg-brown px-6 py-3 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Subscribing…" : "Subscribe and place the first order"}
      </button>
    </form>
  );
}
