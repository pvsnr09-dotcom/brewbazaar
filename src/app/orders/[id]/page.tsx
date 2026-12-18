import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CancelOrderButton } from "@/components/cancel-order-button";
import { OrderStatusBadge } from "@/components/order-status";
import { OrderTimeline } from "@/components/order-timeline";
import { canCancel } from "@/lib/fulfilment";
import { BlockSkeleton, PageShell } from "@/components/page-shell";
import { formatOrderDate, grindLabel } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { requireUser } from "@/server/auth/current-user";
import { getOrderForUser } from "@/server/orders";

export const metadata: Metadata = {
  title: "Order details",
  robots: { index: false },
};

export default function OrderPage({
  params,
  searchParams,
}: PageProps<"/orders/[id]">) {
  return (
    <PageShell>
      <Link
        href="/orders"
        className="text-sm font-medium text-brown-muted underline-offset-4 hover:underline"
      >
        ← Your orders
      </Link>
      <Suspense fallback={<BlockSkeleton label="Loading the order…" />}>
        <OrderDetails params={params} searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function OrderDetails({
  params,
  searchParams,
}: PageProps<"/orders/[id]">) {
  const user = await requireUser("/orders");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  // Another user's order and a missing one are the same "not found". The proxy already answers
  // both with a real 404; this covers anything that slips past it.
  const order = await getOrderForUser(user.id, id);
  if (!order) notFound();
  const justPlaced = query.placed === "1";

  return (
    <article className="mt-4 space-y-6" data-testid="order-detail">
      {justPlaced && order.status === "PAID" && (
        <div
          role="status"
          data-testid="order-confirmation"
          className="rounded-2xl border border-tea/40 bg-tea/10 p-5"
        >
          <p className="font-display text-2xl font-semibold">
            Thank you! Your order is confirmed.
          </p>
          <p className="mt-1 text-sm">
            We&apos;ve received your payment (test mode, no real money).
          </p>
        </div>
      )}

      <header className="space-y-2">
        <h1
          className="font-display text-2xl font-semibold break-all sm:text-3xl"
          data-testid="order-number"
        >
          Order #{order.id}
        </h1>
        <p className="flex flex-wrap items-center gap-3 text-sm text-brown-muted">
          <time dateTime={order.createdAt.toISOString()}>
            {formatOrderDate(order.createdAt)}
          </time>
          <OrderStatusBadge status={order.status} />
        </p>
        {order.status === "FAILED" && (
          <p className="text-sm text-coffee">
            The card was declined, so nothing was charged and no stock was
            reserved.
          </p>
        )}
      </header>

      <ul
        className="divide-y divide-line rounded-2xl border border-line bg-white/60"
        data-testid="order-lines"
      >
        {order.lines.map((line) => (
          <li
            key={line.id}
            data-testid="order-line"
            className="flex justify-between gap-4 p-4"
          >
            <span>
              {line.productSlug ? (
                <Link
                  href={`/products/${line.productSlug}`}
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  {line.productName}
                </Link>
              ) : (
                <span className="font-semibold">{line.productName}</span>
              )}
              <span
                className="block text-sm text-brown-muted"
                data-testid="order-line-pack"
              >
                {line.sizeGrams} g
                {line.grind && <> · {grindLabel(line.grind)}</>} ·{" "}
                {formatPrice(line.unitPricePaise)} × {line.quantity}
              </span>
            </span>
            <span className="font-semibold">
              {formatPrice(line.lineTotalPaise)}
            </span>
          </li>
        ))}
      </ul>

      {order.discountPaise > 0 && (
        <p className="flex justify-between text-sm">
          <span>Discount ({order.couponCode})</span>
          <span data-testid="order-discount">
            −{formatPrice(order.discountPaise)}
          </span>
        </p>
      )}
      <p className="flex justify-between text-lg font-semibold">
        <span>Total</span>
        <span data-testid="order-total">{formatPrice(order.totalPaise)}</span>
      </p>

      {order.status === "PAID" && (
        <section
          aria-labelledby="tracking-heading"
          data-testid="order-tracking"
          className="rounded-2xl border border-line p-5 text-sm"
        >
          <h2 id="tracking-heading" className="font-semibold">
            Tracking
          </h2>
          <div className="mt-3">
            <OrderTimeline
              current={order.fulfilmentStatus}
              events={order.statusEvents}
            />
          </div>
          {(order.courierName || order.trackingNumber) && (
            <p className="mt-3" data-testid="order-courier">
              {order.courierName ?? "Courier"}
              {order.trackingNumber && (
                <>
                  {" "}
                  · tracking number{" "}
                  <span className="font-mono">{order.trackingNumber}</span>
                </>
              )}
            </p>
          )}
          {canCancel(order.fulfilmentStatus) && (
            <div className="mt-4">
              <p className="mb-2 text-brown-muted">
                You can cancel until the order is packed. The packs go back into
                stock.
              </p>
              <CancelOrderButton orderId={order.id} />
            </div>
          )}
        </section>
      )}

      <section
        aria-labelledby="delivery-heading"
        className="rounded-2xl border border-line p-5 text-sm"
      >
        <h2 id="delivery-heading" className="font-semibold">
          Delivery address
        </h2>
        <address className="mt-2 leading-relaxed not-italic">
          {order.address.fullName}
          <br />
          {order.address.line1}
          {order.address.line2 && (
            <>
              <br />
              {order.address.line2}
            </>
          )}
          <br />
          {order.address.city}, {order.address.state} {order.address.pincode}
          <br />
          Phone {order.address.phone}
        </address>
        {order.paymentRef && (
          <p className="mt-3 text-brown-muted">
            Payment reference:{" "}
            <span className="font-mono">{order.paymentRef}</span>
          </p>
        )}
      </section>
    </article>
  );
}
