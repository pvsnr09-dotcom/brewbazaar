"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/current-user";
import { resolveTicket } from "@/server/tickets";

export async function resolveTicketAction(form: FormData) {
  await requireAdmin("/admin/tickets");
  const id = z
    .string()
    .regex(/^[a-z0-9]{20,40}$/)
    .safeParse(String(form.get("id") ?? ""));
  if (id.success) await resolveTicket(id.data);
  redirect("/admin/tickets");
}
