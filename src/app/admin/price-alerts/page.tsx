import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { BlockSkeleton } from "@/components/page-shell";
import { formatOrderDate } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { requireAdmin } from "@/server/auth/current-user";
import { listPriceAlerts } from "@/server/price-guard";

export const metadata: Metadata = {
  title: "Admin · Price alerts",
  robots: { index: false, follow: false },
};

const REASONS: Record<string, string> = {
  BELOW_MIN: "Below the pack's minimum price",
  BELOW_FLOOR: "Below the ₹50 floor",
  DISCOUNT_OVER_70: "Discount over 70%",
  AI: "AI price check",
};

export default function PriceAlertsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading price alerts…" />}>
        <AlertsList />
      </Suspense>
    </div>
  );
}

async function AlertsList() {
  await requireAdmin("/admin/price-alerts");
  const alerts = await listPriceAlerts();
  return (
    <section data-testid="admin-price-alerts">
      <AdminNav current="price-alerts" />
      <h1 className="mt-6 font-display text-3xl font-semibold sm:text-4xl">
        Price alerts
      </h1>
      <p className="mt-2 text-sm text-brown-muted">
        Orders the wrong-price guard blocked, and packs the daily AI scan
        flagged. Newest first.
      </p>
      {alerts.length === 0 ? (
        <p
          data-testid="price-alerts-empty"
          className="mt-6 rounded-2xl border border-dashed border-line p-6 text-brown-muted"
        >
          No price alerts.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Price alerts</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-4">
                  When
                </th>
                <th scope="col" className="py-2 pr-4">
                  Pack
                </th>
                <th scope="col" className="py-2 pr-4">
                  Attempted price
                </th>
                <th scope="col" className="py-2 pr-4">
                  Reason
                </th>
                <th scope="col" className="py-2 pr-4">
                  Source
                </th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((alert) => (
                <tr
                  key={alert.id}
                  data-testid="price-alert"
                  className="border-b border-line align-top"
                >
                  <td className="py-2 pr-4">
                    {formatOrderDate(alert.createdAt)}
                  </td>
                  <td className="py-2 pr-4">
                    {alert.productName}, {alert.sizeGrams} g
                  </td>
                  <td className="py-2 pr-4">
                    {formatPrice(alert.attemptedPricePaise)}
                  </td>
                  <td className="py-2 pr-4">
                    {REASONS[alert.reason] ?? alert.reason}
                    {alert.detail && (
                      <span className="block text-xs text-brown-muted">
                        {alert.detail}
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-4">{alert.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
