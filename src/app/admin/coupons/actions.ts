"use server";

import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/current-user";
import {
  couponFormSchema,
  deleteCoupon,
  saveCoupon,
  setCouponActive,
} from "@/server/coupons";

const idSchema = z.string().regex(/^[a-z0-9]{20,40}$/);

function fields(form: FormData) {
  const text = (k: string) => String(form.get(k) ?? "");
  return {
    code: text("code"),
    description: text("description"),
    type: text("type"),
    value: text("value"),
    minOrder: text("minOrder"),
  };
}

function back(message: string): never {
  redirect(`/admin/coupons?msg=${encodeURIComponent(message)}`);
}

/** Every action re-checks the ADMIN role on the server. */
export async function saveCouponAction(form: FormData) {
  await requireAdmin("/admin/coupons");
  const idRaw = form.get("id");
  const id = idRaw ? idSchema.safeParse(String(idRaw)) : null;
  if (id && !id.success) back("Unknown coupon");
  const parsed = couponFormSchema.safeParse(fields(form));
  if (!parsed.success)
    back(parsed.error.issues[0]?.message ?? "Check the fields");
  try {
    await saveCoupon(id?.data ?? null, parsed.data);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      back("That code already exists");
    throw error;
  }
  back(`Saved ${parsed.data.code}`);
}

export async function toggleCouponAction(form: FormData) {
  await requireAdmin("/admin/coupons");
  const id = idSchema.safeParse(String(form.get("id") ?? ""));
  if (!id.success) back("Unknown coupon");
  await setCouponActive(id.data, form.get("active") === "true");
  back("Updated");
}

export async function deleteCouponAction(form: FormData) {
  await requireAdmin("/admin/coupons");
  const id = idSchema.safeParse(String(form.get("id") ?? ""));
  if (!id.success) back("Unknown coupon");
  await deleteCoupon(id.data);
  back("Deleted");
}
