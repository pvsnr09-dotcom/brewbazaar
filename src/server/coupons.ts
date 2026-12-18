import { type Prisma } from "@prisma/client";
import { z } from "zod";
import {
  COUPON_CODE,
  couponDiscountPaise,
  INVALID_COUPON_MESSAGE,
  minOrderMessage,
  normaliseCode,
} from "@/lib/coupons";
import { db } from "@/lib/db";
import { rupeesToPaise, RUPEES_PATTERN } from "@/lib/money";

type Client = Prisma.TransactionClient | typeof db;

export type CouponRow = {
  id: string;
  code: string;
  description: string;
  type: "PERCENT" | "FLAT";
  value: number;
  minOrderPaise: number;
  active: boolean;
};

const SELECT = {
  id: true,
  code: true,
  description: true,
  type: true,
  value: true,
  minOrderPaise: true,
  active: true,
} as const;

export type CouponCheck =
  | { ok: true; code: string; discountPaise: number; description: string }
  | { ok: false; message: string };

/** Checks a code against a subtotal (server prices). Used by the cart and again at checkout. */
export async function evaluateCoupon(
  client: Client,
  rawCode: string,
  subtotalPaise: number,
): Promise<CouponCheck> {
  const code = normaliseCode(rawCode);
  if (!COUPON_CODE.test(code))
    return { ok: false, message: INVALID_COUPON_MESSAGE };
  const coupon = await client.coupon.findUnique({
    where: { code },
    select: SELECT,
  });
  if (!coupon || !coupon.active)
    return { ok: false, message: INVALID_COUPON_MESSAGE };
  if (subtotalPaise < coupon.minOrderPaise)
    return {
      ok: false,
      message: minOrderMessage(coupon.minOrderPaise, subtotalPaise),
    };
  return {
    ok: true,
    code,
    description: coupon.description,
    discountPaise: couponDiscountPaise(
      coupon.type,
      coupon.value,
      subtotalPaise,
    ),
  };
}

export async function listCoupons(activeOnly: boolean): Promise<CouponRow[]> {
  return db.coupon.findMany({
    where: activeOnly ? { active: true } : {},
    orderBy: { code: "asc" },
    select: SELECT,
  });
}

/** Admin form: rupees in, paise stored. PERCENT value is a whole percent 1–90. */
export const couponFormSchema = z
  .object({
    code: z
      .string()
      .transform(normaliseCode)
      .pipe(z.string().regex(COUPON_CODE, "Code: 3–20 letters or digits")),
    description: z.string().trim().min(3, "Describe the offer").max(120),
    type: z.enum(["PERCENT", "FLAT"], { error: "Choose percent or flat" }),
    value: z.string().trim().regex(RUPEES_PATTERN, "Enter a number"),
    minOrder: z
      .string()
      .trim()
      .transform((v) => (v === "" ? "0" : v))
      .pipe(z.string().regex(RUPEES_PATTERN, "Enter the minimum in rupees")),
  })
  .transform((f, ctx) => {
    const minOrderPaise = rupeesToPaise(f.minOrder) ?? 0;
    let value: number;
    if (f.type === "PERCENT") {
      value = Number(f.value);
      if (!Number.isInteger(value) || value < 1 || value > 90) {
        ctx.addIssue({
          code: "custom",
          path: ["value"],
          message: "Percent must be 1–90",
        });
        return z.NEVER;
      }
    } else {
      value = rupeesToPaise(f.value) ?? 0;
      if (value <= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["value"],
          message: "Amount must be more than ₹0",
        });
        return z.NEVER;
      }
    }
    return {
      code: f.code,
      description: f.description,
      type: f.type,
      value,
      minOrderPaise,
    };
  });

export type CouponInput = z.output<typeof couponFormSchema>;

/** Applies a code to the user's cart (null removes it). */
export async function setCartCoupon(
  userId: string,
  rawCode: string | null,
  subtotalPaise: number,
): Promise<CouponCheck | { ok: true; removed: true }> {
  if (rawCode === null) {
    await db.cart.updateMany({ where: { userId }, data: { couponCode: null } });
    return { ok: true, removed: true };
  }
  const check = await evaluateCoupon(db, rawCode, subtotalPaise);
  if (!check.ok) return check;
  const cart = await db.cart.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!cart) return { ok: false, message: "Your cart is empty." };
  await db.cart.update({
    where: { id: cart.id },
    data: { couponCode: check.code },
  });
  return check;
}

export async function getCartCouponCode(
  userId: string,
): Promise<string | null> {
  const cart = await db.cart.findUnique({
    where: { userId },
    select: { couponCode: true },
  });
  return cart?.couponCode ?? null;
}

/** The cart page's view of its coupon (pages never touch the DB directly). */
export async function checkCartCoupon(
  code: string,
  subtotalPaise: number,
): Promise<CouponCheck> {
  return evaluateCoupon(db, code, subtotalPaise);
}

export async function saveCoupon(id: string | null, data: CouponInput) {
  if (id) await db.coupon.update({ where: { id }, data });
  else await db.coupon.create({ data });
}

export async function setCouponActive(id: string, active: boolean) {
  await db.coupon.updateMany({ where: { id }, data: { active } });
}

/** Orders keep their coupon code as a snapshot, so deleting a coupon never breaks history. */
export async function deleteCoupon(id: string) {
  await db.coupon.deleteMany({ where: { id } });
}
