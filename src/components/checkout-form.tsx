"use client";

import { useHydrated } from "@/lib/use-hydrated";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AddressFields } from "@/components/address-fields";
import { FormField } from "@/components/form-field";
import { loginPathFor } from "@/lib/auth-paths";
import { notifyCartChanged, readErrorMessage } from "@/lib/cart-events";

type Alert = {
  kind: "declined" | "stock" | "error";
  text: string;
  cartLink?: boolean;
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

function readString(body: unknown, key: "orderId" | "error"): string | null {
  if (body && typeof body === "object" && key in body) {
    const value: unknown = (body as Record<string, unknown>)[key];
    return typeof value === "string" ? value : null;
  }
  return null;
}

/**
 * Address + mock card. Sends everything to POST /api/checkout, which validates it again and
 * computes the total from the database. One idempotency key per attempt (hidden field): a double
 * click sends the same key, so only one order is created. After a decline a new key is made for
 * the next attempt. Card fields are never stored in the browser beyond this form.
 */
export function CheckoutForm({ idempotencyKey }: { idempotencyKey: string }) {
  const router = useRouter();
  const [key, setKey] = useState(idempotencyKey);
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<Alert | null>(null);
  const submitting = useRef(false);

  async function submit(form: HTMLFormElement) {
    if (submitting.current) return; // a second click while the first is in flight
    submitting.current = true;
    setBusy(true);
    setErrors({});
    setAlert(null);
    const data = Object.fromEntries(new FormData(form));
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      if (response.status === 401) {
        window.location.assign(loginPathFor("/checkout"));
        return;
      }
      const body: unknown = await response.json().catch(() => null);
      const orderId = readString(body, "orderId");
      if (response.ok && orderId) {
        notifyCartChanged();
        router.push(`/orders/${orderId}?placed=1`);
        return; // keep the button disabled while the confirmation loads
      }

      const error = readString(body, "error");
      if (response.status === 402) {
        setKey(crypto.randomUUID()); // the declined attempt is recorded; a retry is a new attempt
        setAlert({
          kind: "declined",
          text: readErrorMessage(body, "Your card was declined."),
        });
      } else if (error === "invalid_input") {
        setErrors(readFieldErrors(body));
        setAlert({ kind: "error", text: "Check the highlighted fields." });
      } else if (
        error === "out_of_stock" ||
        error === "unavailable" ||
        error === "empty_cart"
      ) {
        setAlert({
          kind: "stock",
          text: readErrorMessage(
            body,
            "Your cart changed. Review it and try again.",
          ),
          cartLink: true,
        });
      } else {
        if (error === "already_submitted") setKey(crypto.randomUUID());
        setAlert({
          kind: "error",
          text: readErrorMessage(body, "Something went wrong. Try again."),
        });
      }
    } catch {
      setAlert({
        kind: "error",
        text: "Couldn't reach the server. Try again.",
      });
    }
    submitting.current = false;
    setBusy(false);
  }

  return (
    <form
      method="post"
      noValidate
      data-testid="checkout-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(event.currentTarget);
      }}
      className="space-y-8"
    >
      <input type="hidden" name="idempotencyKey" value={key} />

      <AddressFields errors={errors} />

      <fieldset className="space-y-4">
        <legend className="font-display text-xl font-semibold">
          Payment (test mode)
        </legend>
        <p className="text-sm text-brown-muted" id="test-card-help">
          No real money is charged. Use <strong>4242 4242 4242 4242</strong>{" "}
          (approved) or <strong>4000 0000 0000 0002</strong> (declined), any
          future expiry and any 3-digit code.
        </p>
        <FormField
          label="Card number"
          name="cardNumber"
          inputMode="numeric"
          autoComplete="cc-number"
          maxLength={23}
          error={errors.cardNumber}
          testId="checkout-cardNumber"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Expiry (MM/YY)"
            name="expiry"
            inputMode="numeric"
            autoComplete="cc-exp"
            maxLength={5}
            placeholder="MM/YY"
            error={errors.expiry}
            testId="checkout-expiry"
          />
          <FormField
            label="Security code (CVC)"
            name="cvc"
            inputMode="numeric"
            autoComplete="cc-csc"
            maxLength={4}
            error={errors.cvc}
            testId="checkout-cvc"
          />
        </div>
      </fieldset>

      {alert && (
        <div
          role="alert"
          data-testid={
            alert.kind === "declined" ? "checkout-declined" : "checkout-error"
          }
          className="rounded-xl border border-coffee/40 bg-coffee/10 p-4 text-sm"
        >
          {alert.text}{" "}
          {alert.cartLink && (
            <Link
              href="/cart"
              className="font-semibold underline underline-offset-4"
            >
              Review your cart
            </Link>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={busy || !hydrated}
        data-testid="place-order"
        className="w-full rounded-full bg-brown px-6 py-3 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Placing order…" : "Place order"}
      </button>
    </form>
  );
}
