import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { BlockSkeleton } from "@/components/page-shell";
import { formatOrderDate } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { requireAdmin } from "@/server/auth/current-user";
import { listExpiringBatches } from "@/server/batches";

export const metadata: Metadata = {
  title: "Admin · Expiry",
  robots: { index: false, follow: false },
};

export default function ExpiryPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading batches…" />}>
        <ExpiryList />
      </Suspense>
    </div>
  );
}

async function ExpiryList() {
  await requireAdmin("/admin/expiry");
  await connection();
  const now = new Date();
  const rows = await listExpiringBatches(now, 90);
  const total = rows.reduce((s, r) => s + r.valueAtRiskPaise, 0);
  return (
    <section data-testid="admin-expiry">
      <AdminNav current="expiry" />
      <h1 className="mt-6 font-display text-3xl font-semibold sm:text-4xl">
        Expiring within 90 days
      </h1>
      <p className="mt-2 text-sm text-brown-muted">
        Batches with units left, soonest first. Value at risk = units × list
        price: {formatPrice(total)}.
      </p>
      {rows.length === 0 ? (
        <p
          data-testid="expiry-empty"
          className="mt-6 rounded-2xl border border-dashed border-line p-6 text-brown-muted"
        >
          Nothing expires in the next 90 days.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Batches expiring within 90 days
            </caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-4">
                  Pack
                </th>
                <th scope="col" className="py-2 pr-4">
                  Best before
                </th>
                <th scope="col" className="py-2 pr-4">
                  Units
                </th>
                <th scope="col" className="py-2 pr-4">
                  Value at risk
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.batchId}
                  data-testid="expiry-row"
                  className="border-b border-line"
                >
                  <td className="py-2 pr-4">
                    <Link
                      href={`/admin/products/${r.productId}/edit`}
                      className="underline-offset-4 hover:underline"
                    >
                      {r.productName}
                    </Link>
                    , {r.sizeGrams} g
                  </td>
                  <td className="py-2 pr-4">
                    {formatOrderDate(r.expiresAt)}
                    {r.expiresAt <= now && " (expired)"}
                  </td>
                  <td className="py-2 pr-4">{r.quantity}</td>
                  <td className="py-2 pr-4">
                    {formatPrice(r.valueAtRiskPaise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
