import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import {
  AdvanceOrderButton,
  TrackingForm,
} from "@/components/admin/order-actions";
import { OrderStatusBadge } from "@/components/order-status";
import { OrderTimeline } from "@/components/order-timeline";
import { BlockSkeleton } from "@/components/page-shell";
import { fulfilmentLabel } from "@/lib/fulfilment";
import { formatOrderDate, grindLabel } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { getAdminOrder } from "@/server/admin-orders";
import { requireAdmin } from "@/server/auth/current-user";

export const metadata: Metadata = {
  title: "Admin · Order",
  robots: { index: false, follow: false },
};

export default function AdminOrderPage({
  params,
}: PageProps<"/admin/orders/[id]">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading the order…" />}>
        <OrderDetail params={params} />
      </Suspense>
    </div>
  );
}

async function OrderDetail({
  params,
}: Pick<PageProps<"/admin/orders/[id]">, "params">) {
  const { id } = await params;
  await requireAdmin(`/admin/orders/${id}`);
  const order = await getAdminOrder(id);
  if (!order) notFound();
  return (
    <section data-testid="admin-order-detail">
      <AdminNav current="orders" />
      <p className="mt-6 text-sm">
        <Link href="/admin/orders" className="underline underline-offset-4">
          ← All orders
        </Link>
      </p>
      <h1 className="mt-2 font-display text-2xl font-semibold break-all sm:text-3xl">
        Order {order.id}
      </h1>
      <p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-brown-muted">
        {formatOrderDate(order.createdAt)} · {order.customerEmail} ·{" "}
        {formatPrice(order.totalPaise)}
        <OrderStatusBadge status={order.status} />
        <span data-testid="admin-order-fulfilment">
          {fulfilmentLabel(order.fulfilmentStatus)}
        </span>
      </p>

      <ul className="mt-4 space-y-1 text-sm" aria-label="Items">
        {order.items.map((item, index) => (
          <li key={index}>
            {item.quantity} × {item.productName}, {item.sizeGrams} g
            {item.grind && <> · {grindLabel(item.grind)}</>} at{" "}
            {formatPrice(item.unitPricePaise)}
          </li>
        ))}
      </ul>

      {order.discountPaise > 0 && (
        <p className="mt-2 text-sm" data-testid="admin-order-discount">
          Coupon {order.couponCode}: −{formatPrice(order.discountPaise)}
        </p>
      )}

      {order.status === "PAID" ? (
        <>
          <h2 className="mt-8 font-display text-xl font-semibold">Tracking</h2>
          <div className="mt-3">
            <OrderTimeline
              current={order.fulfilmentStatus}
              events={order.timeline}
            />
          </div>
          <div className="mt-4">
            <AdvanceOrderButton
              orderId={order.id}
              current={order.fulfilmentStatus}
            />
          </div>
          <h2 className="mt-8 font-display text-xl font-semibold">Courier</h2>
          <div className="mt-3">
            <TrackingForm
              orderId={order.id}
              courierName={order.courierName}
              trackingNumber={order.trackingNumber}
            />
          </div>
        </>
      ) : (
        <p className="mt-6 text-sm text-brown-muted">
          Only paid orders are tracked.
        </p>
      )}
    </section>
  );
}
