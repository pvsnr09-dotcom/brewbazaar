import type { Metadata } from "next";
import { Suspense } from "react";
import { BlockSkeleton } from "@/components/page-shell";
import { formatOrderDate } from "@/lib/labels";
import { requireUser } from "@/server/auth/current-user";
import { listTicketsForUser } from "@/server/tickets";

export const metadata: Metadata = {
  title: "Your support tickets",
  robots: { index: false, follow: false },
};

export default function TicketsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-semibold">Support tickets</h1>
      <Suspense fallback={<BlockSkeleton label="Loading tickets…" />}>
        <Tickets />
      </Suspense>
    </div>
  );
}

async function Tickets() {
  const user = await requireUser("/account/tickets");
  const tickets = await listTicketsForUser(user.id);
  if (tickets.length === 0)
    return (
      <p className="mt-6 text-brown-muted">
        No tickets. Use the chat to report an issue.
      </p>
    );
  return (
    <ul className="mt-6 space-y-3" data-testid="my-tickets">
      {tickets.map((t) => (
        <li
          key={t.id}
          data-testid="my-ticket"
          className="rounded-2xl border border-line p-4"
        >
          <p className="font-semibold">
            #{t.number} · {t.status === "OPEN" ? "Open" : "Resolved"}
          </p>
          <p className="text-sm text-brown-muted">
            {formatOrderDate(t.createdAt)}
          </p>
          <p className="mt-1">{t.description}</p>
        </li>
      ))}
    </ul>
  );
}
