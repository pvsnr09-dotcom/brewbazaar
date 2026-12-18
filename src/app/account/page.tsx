import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LogoutButton } from "@/components/auth-forms";
import { CancelSubscriptionButton } from "@/components/cancel-subscription-button";
import { BlockSkeleton, PageShell } from "@/components/page-shell";
import { formatOrderDate, grindLabel } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { requireUser } from "@/server/auth/current-user";
import { listActiveSubscriptions } from "@/server/subscriptions";

export const metadata: Metadata = { title: "Your account" };

export default function AccountPage() {
  return (
    <PageShell title="Your account">
      <Suspense fallback={<BlockSkeleton label="Loading your account…" />}>
        <AccountDetails />
      </Suspense>
    </PageShell>
  );
}

async function AccountDetails() {
  // Server-side check (the proxy's cookie check is only optimistic).
  const user = await requireUser("/account");
  return (
    <section data-testid="account-details" className="space-y-6">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-2xl border border-line bg-white/60 p-6">
        {user.name && (
          <>
            <dt className="text-brown-muted">Name</dt>
            <dd data-testid="account-name">{user.name}</dd>
          </>
        )}
        <dt className="text-brown-muted">Email</dt>
        <dd data-testid="account-email" className="break-all">
          {user.email}
        </dd>
        <dt className="text-brown-muted">Role</dt>
        <dd data-testid="account-role">
          {user.role === "ADMIN" ? "Admin" : "Customer"}
        </dd>
      </dl>

      <nav
        aria-label="Account"
        className="flex flex-wrap gap-3 text-sm font-medium"
      >
        <Link
          href="/orders"
          className="inline-flex min-h-11 items-center rounded-full px-2 underline underline-offset-4 hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-brown"
        >
          Your orders
        </Link>
        <Link
          href="/cart"
          className="inline-flex min-h-11 items-center rounded-full px-2 underline underline-offset-4 hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-brown"
        >
          Your cart
        </Link>
        {user.role === "ADMIN" && (
          <Link
            href="/admin"
            data-testid="admin-link"
            className="inline-flex min-h-11 items-center rounded-full px-2 underline underline-offset-4 hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-brown"
          >
            Admin dashboard
          </Link>
        )}
      </nav>

      <Subscriptions userId={user.id} />

      <LogoutButton />
    </section>
  );
}

/** The user's ACTIVE subscriptions only (the query filters by the signed-in user's id). */
async function Subscriptions({ userId }: { userId: string }) {
  const subscriptions = await listActiveSubscriptions(userId);
  return (
    <section
      aria-labelledby="subscriptions-heading"
      data-testid="subscriptions"
      className="rounded-2xl border border-line bg-white/60 p-6"
    >
      <h2
        id="subscriptions-heading"
        className="font-display text-xl font-semibold"
      >
        Monthly subscriptions
      </h2>
      {subscriptions.length === 0 ? (
        <p data-testid="subscriptions-empty" className="mt-3 text-brown-muted">
          You have no active subscriptions. Choose &ldquo;Subscribe
          monthly&rdquo; on any product page to start one.
        </p>
      ) : (
        <ul className="mt-4 space-y-4">
          {subscriptions.map((sub) => (
            <li
              key={sub.id}
              data-testid="subscription"
              data-subscription-id={sub.id}
              className="flex flex-wrap items-start justify-between gap-4 border-t border-line pt-4 first:border-t-0 first:pt-0"
            >
              <div>
                <Link
                  href={`/products/${sub.slug}`}
                  data-testid="subscription-product"
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  {sub.productName}
                </Link>
                <p className="text-sm text-brown-muted">
                  {sub.sizeGrams} g
                  {sub.grind && <> · {grindLabel(sub.grind)}</>} ×{" "}
                  {sub.quantity} · {formatPrice(sub.pricePaise * sub.quantity)}{" "}
                  a month
                </p>
                <p className="text-sm" data-testid="subscription-next">
                  Next order: {formatOrderDate(sub.nextRunAt)}
                </p>
                {sub.lastResult && (
                  <p
                    className="text-sm text-brown-muted"
                    data-testid="subscription-last-result"
                  >
                    Last run: {sub.lastResult}
                  </p>
                )}
              </div>
              <CancelSubscriptionButton
                subscriptionId={sub.id}
                productName={sub.productName}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
