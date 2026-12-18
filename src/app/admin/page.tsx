import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { BlockSkeleton, PageShell } from "@/components/page-shell";
import { getAdminSummary } from "@/server/admin";
import { requireAdmin } from "@/server/auth/current-user";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  // No heading in the static shell: nothing about this page is shown until the role is checked.
  return (
    <PageShell>
      <Suspense fallback={<BlockSkeleton label="Loading…" />}>
        <AdminDashboard />
      </Suspense>
    </PageShell>
  );
}

async function AdminDashboard() {
  // Server-side role check. Logged out → login; any role but ADMIN → not found.
  await requireAdmin("/admin");
  const summary = await getAdminSummary();
  const stats = [
    { label: "Products", value: summary.products },
    { label: "Visible in the shop", value: summary.activeProducts },
    { label: "Accounts", value: summary.users },
    { label: "Admins", value: summary.admins },
  ];
  return (
    <section data-testid="admin-dashboard">
      <AdminNav current="dashboard" />
      <h1 className="mt-6 font-display text-3xl font-semibold sm:text-4xl">
        Admin
      </h1>
      <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-line bg-white/60 p-4"
          >
            <dt className="text-sm text-brown-muted">{stat.label}</dt>
            <dd className="mt-1 font-display text-2xl font-semibold">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        <li>
          <Link
            href="/admin/products"
            className="block rounded-2xl border border-line bg-white/60 p-6 hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
          >
            <span className="font-display text-xl font-semibold">Products</span>
            <span className="mt-1 block text-sm text-brown-muted">
              Add, edit, hide and restock teas and coffees.
            </span>
          </Link>
        </li>
        <li>
          <Link
            href="/admin/orders"
            className="block rounded-2xl border border-line bg-white/60 p-6 hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
          >
            <span className="font-display text-xl font-semibold">Orders</span>
            <span className="mt-1 block text-sm text-brown-muted">
              Every customer&apos;s orders, newest first.
            </span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
