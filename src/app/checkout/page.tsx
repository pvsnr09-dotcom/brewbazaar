import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CheckoutForm } from "@/components/checkout-form";
import { BlockSkeleton } from "@/components/page-shell";
import { grindLabel } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { requireUser } from "@/server/auth/current-user";
import { getCart } from "@/server/cart";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-semibold sm:text-4xl">
        Checkout
      </h1>
      <Suspense
        fallback={
          <div className="mt-6">
            <BlockSkeleton label="Loading checkout…" />
          </div>
        }
      >
        <CheckoutContents />
      </Suspense>
    </div>
  );
}

async function CheckoutContents() {
  // Server-side checks (the proxy's are only the first line).
  const user = await requireUser("/checkout");
  const cart = await getCart(user.id);
  if (cart.lines.length === 0) redirect("/cart?notice=empty-cart");

  return (
    <div className="mt-6 grid gap-10 md:grid-cols-[1fr_320px]">
      {/* A fresh idempotency key for this checkout attempt. */}
      <CheckoutForm idempotencyKey={randomUUID()} />

      <aside
        aria-labelledby="summary-heading"
        className="h-fit rounded-2xl border border-line bg-white/60 p-5"
        data-testid="checkout-summary"
      >
        <h2 id="summary-heading" className="font-display text-xl font-semibold">
          Order summary
        </h2>
        <ul className="mt-4 space-y-3 text-sm">
          {cart.lines.map((line) => (
            <li key={line.id} className="flex justify-between gap-3">
              <span>
                {line.productName}
                <span className="block text-brown-muted">
                  {line.sizeGrams} g
                  {line.grind && <> · {grindLabel(line.grind)}</>} ×{" "}
                  {line.quantity}
                </span>
              </span>
              <span className="font-medium">
                {formatPrice(line.lineTotalPaise)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex justify-between border-t border-line pt-4 text-base font-semibold">
          <span>Total</span>
          <span data-testid="checkout-total">
            {formatPrice(cart.subtotalPaise)}
          </span>
        </p>
        <p className="mt-2 text-xs text-brown-muted">
          The total is worked out again on the server when you place the order.
        </p>
        {cart.hasProblems && (
          <p role="alert" className="mt-3 text-sm text-coffee">
            Some items no longer have enough stock. Review your cart before
            ordering.
          </p>
        )}
      </aside>
    </div>
  );
}
