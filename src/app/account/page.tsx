import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LogoutButton } from "@/components/auth-forms";
import { BlockSkeleton, PageShell } from "@/components/page-shell";
import { requireUser } from "@/server/auth/current-user";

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
        <Link href="/orders" className="underline underline-offset-4">
          Your orders
        </Link>
        <Link href="/cart" className="underline underline-offset-4">
          Your cart
        </Link>
        {user.role === "ADMIN" && (
          <Link
            href="/admin"
            data-testid="admin-link"
            className="underline underline-offset-4"
          >
            Admin dashboard
          </Link>
        )}
      </nav>

      <p className="rounded-2xl border border-dashed border-line p-6 text-brown-muted">
        Your monthly subscriptions will appear here (Phase 7).
      </p>

      <LogoutButton />
    </section>
  );
}
