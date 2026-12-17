import type { Metadata } from "next";
import { Suspense } from "react";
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
      <h1 className="font-display text-3xl font-semibold sm:text-4xl">Admin</h1>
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
      <p className="mt-8 rounded-2xl border border-dashed border-line p-6 text-brown-muted">
        Product editing and the order list arrive in Phase 5.
      </p>
    </section>
  );
}
