import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OrderStatusBadge } from "@/components/order-status";
import { BlockSkeleton, PageShell } from "@/components/page-shell";
import { formatOrderDate } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { requireUser } from "@/server/auth/current-user";
import { getOrdersForUser } from "@/server/orders";

export const metadata: Metadata = { title: "Your orders" };

export default function OrdersPage() {
  return (
    <PageShell title="Your orders">
      <Suspense fallback={<BlockSkeleton label="Loading your orders…" />}>
        <OrderList />
      </Suspense>
    </PageShell>
  );
}

async function OrderList() {
  // Server-side check; the list only ever contains this user's orders.
  const user = await requireUser("/orders");
  const orders = await getOrdersForUser(user.id);

  if (orders.length === 0) {
    return (
      <div
        data-testid="orders-empty"
        className="rounded-2xl border border-dashed border-line p-8 text-center"
      >
        <p className="text-lg font-semibold">No orders yet.</p>
        <Link
          href="/products"
          className="mt-3 inline-block font-semibold underline underline-offset-4"
        >
          Find something to brew
        </Link>
      </div>
    );
  }

  return (
    <ul
      className="divide-y divide-line rounded-2xl border border-line bg-white/60"
      data-testid="orders-list"
    >
      {orders.map((order) => (
        <li key={order.id} data-testid="order-row">
          <Link
            href={`/orders/${order.id}`}
            className="grid gap-1 p-4 hover:bg-cream-deep/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brown sm:grid-cols-[1fr_auto] sm:items-center"
          >
            <span>
              <span
                className="block font-semibold break-all"
                data-testid="order-number"
              >
                Order #{order.id}
              </span>
              <span className="block text-sm text-brown-muted">
                <time dateTime={order.createdAt.toISOString()}>
                  {formatOrderDate(order.createdAt)}
                </time>{" "}
                · {order.itemCount} item{order.itemCount === 1 ? "" : "s"}
              </span>
            </span>
            <span className="flex items-center gap-3 sm:justify-end">
              <OrderStatusBadge status={order.status} />
              <span className="font-semibold" data-testid="order-total">
                {formatPrice(order.totalPaise)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
