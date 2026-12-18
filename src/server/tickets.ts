import { db } from "@/lib/db";

export type TicketRow = {
  id: string;
  number: number;
  email: string;
  subject: string;
  description: string;
  status: "OPEN" | "RESOLVED";
  createdAt: Date;
};

const SELECT = {
  id: true,
  number: true,
  email: true,
  subject: true,
  description: true,
  status: true,
  createdAt: true,
} as const;

export async function createTicket(data: {
  userId: string | null;
  email: string;
  subject: string;
  description: string;
}): Promise<TicketRow> {
  return db.supportTicket.create({ data, select: SELECT });
}

/** The user's own tickets only. */
export async function listTicketsForUser(userId: string): Promise<TicketRow[]> {
  return db.supportTicket.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: SELECT,
  });
}

/** One of the user's tickets, or null (another user's ticket looks the same as a missing one). */
export async function getTicketForUser(userId: string, number: number) {
  return db.supportTicket.findFirst({
    where: { userId, number },
    select: SELECT,
  });
}

export async function listAllTickets(): Promise<TicketRow[]> {
  return db.supportTicket.findMany({
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 200,
    select: SELECT,
  });
}

export async function resolveTicket(id: string): Promise<boolean> {
  const { count } = await db.supportTicket.updateMany({
    where: { id },
    data: { status: "RESOLVED" },
  });
  return count === 1;
}
