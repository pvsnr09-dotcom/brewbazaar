import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { BlockSkeleton } from "@/components/page-shell";
import { formatOrderDate } from "@/lib/labels";
import { requireAdmin } from "@/server/auth/current-user";
import { listAllTickets } from "@/server/tickets";
import { resolveTicketAction } from "./actions";

export const metadata: Metadata = {
  title: "Admin · Tickets",
  robots: { index: false, follow: false },
};

export default function AdminTicketsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading tickets…" />}>
        <Tickets />
      </Suspense>
    </div>
  );
}

async function Tickets() {
  await requireAdmin("/admin/tickets");
  const tickets = await listAllTickets();
  return (
    <section data-testid="admin-tickets">
      <AdminNav current="tickets" />
      <h1 className="mt-6 font-display text-3xl font-semibold sm:text-4xl">
        Support tickets
      </h1>
      {tickets.length === 0 ? (
        <p className="mt-6 text-brown-muted">No tickets.</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {tickets.map((t) => (
            <li
              key={t.id}
              data-testid="admin-ticket"
              className="rounded-2xl border border-line bg-white/60 p-4"
            >
              <p className="font-semibold">
                #{t.number} ·{" "}
                <span data-testid="admin-ticket-status">
                  {t.status === "OPEN" ? "Open" : "Resolved"}
                </span>{" "}
                · {t.email}
              </p>
              <p className="text-sm text-brown-muted">
                {formatOrderDate(t.createdAt)}
              </p>
              <p className="mt-1" data-testid="admin-ticket-description">
                {t.description}
              </p>
              {t.status === "OPEN" && (
                <form action={resolveTicketAction} className="mt-2">
                  <input type="hidden" name="id" value={t.id} />
                  <button
                    type="submit"
                    data-testid="ticket-resolve"
                    className="min-h-11 rounded-full border border-brown px-4 font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-brown"
                  >
                    Mark resolved
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
