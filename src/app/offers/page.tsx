import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CopyCodeButton } from "@/components/copy-code-button";
import { BlockSkeleton } from "@/components/page-shell";
import { couponLabel } from "@/lib/coupons";
import { formatPrice } from "@/lib/money";
import { listCoupons } from "@/server/coupons";

export const metadata: Metadata = {
  title: "Offers",
  description: "Coupon codes you can use on BrewBazaar today.",
};

export default function OffersPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-semibold sm:text-4xl">
        Offers
      </h1>
      <p className="mt-2 text-brown-muted">
        One coupon per order. Apply it in your cart.
      </p>
      <Suspense fallback={<BlockSkeleton label="Loading offers…" />}>
        <OffersList />
      </Suspense>
    </div>
  );
}

async function OffersList() {
  await connection(); // codes change when an admin edits them
  const coupons = await listCoupons(true);
  if (coupons.length === 0)
    return (
      <p className="mt-6 rounded-2xl border border-dashed border-line p-6 text-brown-muted">
        No offers right now.
      </p>
    );
  return (
    <ul className="mt-6 space-y-4" data-testid="offers-list">
      {coupons.map((c) => (
        <li
          key={c.id}
          data-testid="offer"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/60 p-5"
        >
          <div>
            <p
              className="font-mono text-lg font-semibold"
              data-testid="offer-code"
            >
              {c.code}
            </p>
            <p>
              {couponLabel(c.type, c.value)} · {c.description}
            </p>
            {c.minOrderPaise > 0 && (
              <p className="text-sm text-brown-muted">
                On orders of {formatPrice(c.minOrderPaise)} or more
              </p>
            )}
          </div>
          <CopyCodeButton code={c.code} />
        </li>
      ))}
    </ul>
  );
}
