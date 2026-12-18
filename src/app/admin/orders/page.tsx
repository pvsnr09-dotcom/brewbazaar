import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { OrderStatusBadge } from "@/components/order-status";
import { BlockSkeleton } from "@/components/page-shell";
import { formatOrderDate, grindLabel, orderStatusLabel } from "@/lib/labels";
import { FULFILMENT_STATUSES, fulfilmentLabel } from "@/lib/fulfilment";
import { formatPrice } from "@/lib/money";
import { adminOrdersQuerySchema, ORDER_STATUSES } from "@/lib/validation/admin";
import { listAdminOrders } from "@/server/admin-orders";
import { requireAdmin } from "@/server/auth/current-user";

export const metadata: Metadata = {
  title: "Admin · Orders",
  robots: { index: false, follow: false },
};

export default function AdminOrdersPage({
  searchParams,
}: PageProps<"/admin/orders">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading orders…" />}>
        <OrdersList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function OrdersList({
  searchParams,
}: Pick<PageProps<"/admin/orders">, "searchParams">) {
  const params = await searchParams;
  await requireAdmin("/admin/orders");
  const query = adminOrdersQuerySchema.parse(params);
  const { orders, total, page, pageCount } = await listAdminOrders(query);
  const filtered = query.status || query.fulfilment;
  const pageHref = (n: number) =>
    `/admin/orders?${new URLSearchParams({
      ...(query.status ? { status: query.status } : {}),
      ...(query.fulfilment ? { fulfilment: query.fulfilment } : {}),
      page: String(n),
    })}`;

  return (
    <section data-testid="admin-orders">
      <AdminNav current="orders" />
      <h1 className="mt-6 font-display text-3xl font-semibold sm:text-4xl">
        Orders
      </h1>

      <form
        method="get"
        aria-label="Filter orders"
        className="mt-6 flex flex-wrap items-end gap-4"
      >
        <div>
          <label htmlFor="order-status" className="block text-sm font-medium">
            Status
          </label>
          <select
            id="order-status"
            name="status"
            defaultValue={query.status ?? ""}
            data-testid="admin-order-status"
            className="mt-1 block min-h-11 rounded-lg border border-line bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown"
          >
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {orderStatusLabel(status)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label
            htmlFor="order-fulfilment"
            className="block text-sm font-medium"
          >
            Tracking
          </label>
          <select
            id="order-fulfilment"
            name="fulfilment"
            defaultValue={query.fulfilment ?? ""}
            data-testid="admin-order-fulfilment-filter"
            className="mt-1 block min-h-11 rounded-lg border border-line bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown"
          >
            <option value="">Any</option>
            {FULFILMENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {fulfilmentLabel(status)}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="min-h-11 rounded-full border border-brown px-5 font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
        >
          Filter
        </button>
      </form>

      <p className="mt-6 text-sm text-brown-muted">
        {total} {total === 1 ? "order" : "orders"}, newest first
        {pageCount > 1 ? ` · page ${page} of ${pageCount}` : ""}
      </p>

      {orders.length === 0 ? (
        <p
          data-testid="admin-orders-empty"
          className="mt-4 rounded-2xl border border-dashed border-line p-6 text-brown-muted"
        >
          No orders{filtered ? " with this status" : " yet"}.
        </p>
      ) : (
        <ul className="mt-4 space-y-4">
          {orders.map((order) => (
            <li
              key={order.id}
              data-testid="admin-order"
              data-order-id={order.id}
              className="rounded-2xl border border-line bg-white/60 p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  <Link
                    href={`/admin/orders/${order.id}`}
                    data-testid="admin-order-link"
                    className="underline-offset-4 hover:underline"
                  >
                    <span className="sr-only">Order </span>
                    <span className="break-all">{order.id}</span>
                  </Link>
                </p>
                <span className="flex items-center gap-2 text-sm">
                  {order.status === "PAID" &&
                    fulfilmentLabel(order.fulfilmentStatus)}
                  <OrderStatusBadge status={order.status} />
                </span>
              </div>
              <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                <dt className="text-brown-muted">Customer</dt>
                <dd className="break-all" data-testid="admin-order-email">
                  {order.customerEmail}
                </dd>
                <dt className="text-brown-muted">Date</dt>
                <dd>{formatOrderDate(order.createdAt)}</dd>
                <dt className="text-brown-muted">Total</dt>
                <dd className="font-semibold" data-testid="admin-order-total">
                  {formatPrice(order.totalPaise)}
                </dd>
                <dt className="text-brown-muted">Payment ref</dt>
                <dd className="font-mono text-xs leading-5 break-all">
                  {order.paymentRef ?? "—"}
                </dd>
              </dl>
              <ul
                className="mt-3 space-y-1 border-t border-line pt-3 text-sm"
                aria-label="Items"
              >
                {order.items.map((item, index) => (
                  <li key={index} data-testid="admin-order-item">
                    {item.quantity} × {item.productName}, {item.sizeGrams} g
                    {item.grind && <> · {grindLabel(item.grind)}</>} at{" "}
                    {formatPrice(item.unitPricePaise)}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {pageCount > 1 && (
        <nav aria-label="Pages" className="mt-6 flex gap-3">
          {page > 1 && (
            <Link
              href={pageHref(page - 1)}
              className="inline-flex min-h-11 items-center rounded-full border border-line px-4 underline-offset-4 hover:underline"
            >
              Newer orders
            </Link>
          )}
          {page < pageCount && (
            <Link
              href={pageHref(page + 1)}
              className="inline-flex min-h-11 items-center rounded-full border border-line px-4 underline-offset-4 hover:underline"
            >
              Older orders
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}
