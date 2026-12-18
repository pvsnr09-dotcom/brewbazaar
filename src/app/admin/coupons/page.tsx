import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { BlockSkeleton } from "@/components/page-shell";
import { couponLabel } from "@/lib/coupons";
import { formatPrice, paiseToRupees } from "@/lib/money";
import { requireAdmin } from "@/server/auth/current-user";
import { type CouponRow, listCoupons } from "@/server/coupons";
import {
  deleteCouponAction,
  saveCouponAction,
  toggleCouponAction,
} from "./actions";

export const metadata: Metadata = {
  title: "Admin · Coupons",
  robots: { index: false, follow: false },
};

const INPUT =
  "mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-brown";
const BTN =
  "min-h-11 rounded-full border border-brown px-4 font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-brown";

export default function CouponsPage({
  searchParams,
}: PageProps<"/admin/coupons">) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading coupons…" />}>
        <Coupons searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function CouponFields({ c, prefix }: { c?: CouponRow; prefix: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-5">
      <div>
        <label htmlFor={`${prefix}-code`} className="block text-sm font-medium">
          Code
        </label>
        <input
          id={`${prefix}-code`}
          name="code"
          defaultValue={c?.code}
          required
          maxLength={20}
          className={INPUT}
          data-testid="coupon-form-code"
        />
      </div>
      <div className="sm:col-span-2">
        <label
          htmlFor={`${prefix}-description`}
          className="block text-sm font-medium"
        >
          Description
        </label>
        <input
          id={`${prefix}-description`}
          name="description"
          defaultValue={c?.description}
          required
          maxLength={120}
          className={INPUT}
          data-testid="coupon-form-description"
        />
      </div>
      <div>
        <label htmlFor={`${prefix}-type`} className="block text-sm font-medium">
          Type
        </label>
        <select
          id={`${prefix}-type`}
          name="type"
          defaultValue={c?.type ?? "PERCENT"}
          className={INPUT}
          data-testid="coupon-form-type"
        >
          <option value="PERCENT">Percent off</option>
          <option value="FLAT">Flat ₹ off</option>
        </select>
      </div>
      <div>
        <label
          htmlFor={`${prefix}-value`}
          className="block text-sm font-medium"
        >
          Value (% or ₹)
        </label>
        <input
          id={`${prefix}-value`}
          name="value"
          inputMode="decimal"
          defaultValue={
            c
              ? c.type === "PERCENT"
                ? String(c.value)
                : paiseToRupees(c.value)
              : ""
          }
          required
          className={INPUT}
          data-testid="coupon-form-value"
        />
      </div>
      <div>
        <label
          htmlFor={`${prefix}-minOrder`}
          className="block text-sm font-medium"
        >
          Minimum order (₹)
        </label>
        <input
          id={`${prefix}-minOrder`}
          name="minOrder"
          inputMode="decimal"
          defaultValue={c ? paiseToRupees(c.minOrderPaise) : "0"}
          className={INPUT}
          data-testid="coupon-form-min"
        />
      </div>
    </div>
  );
}

async function Coupons({
  searchParams,
}: Pick<PageProps<"/admin/coupons">, "searchParams">) {
  const query = await searchParams;
  await requireAdmin("/admin/coupons");
  const coupons = await listCoupons(false);
  const msg = typeof query.msg === "string" ? query.msg.slice(0, 120) : null;
  return (
    <section data-testid="admin-coupons">
      <AdminNav current="coupons" />
      <h1 className="mt-6 font-display text-3xl font-semibold sm:text-4xl">
        Coupons
      </h1>
      {msg && (
        <p
          role="status"
          className="mt-4 rounded-xl border border-line p-3 text-sm"
          data-testid="coupon-msg"
        >
          {msg}
        </p>
      )}
      <form
        action={saveCouponAction}
        className="mt-6 space-y-3 rounded-2xl border border-line p-5"
        aria-label="Add a coupon"
        data-testid="coupon-add-form"
      >
        <h2 className="font-semibold">Add a coupon</h2>
        <CouponFields prefix="new" />
        <button type="submit" className={BTN} data-testid="coupon-add">
          Add coupon
        </button>
      </form>
      <ul className="mt-6 space-y-4">
        {coupons.map((c) => (
          <li
            key={c.id}
            data-testid="admin-coupon"
            className="rounded-2xl border border-line bg-white/60 p-5"
          >
            <p className="font-mono font-semibold">
              {c.code} · {couponLabel(c.type, c.value)}
              {c.minOrderPaise > 0 &&
                ` · min ${formatPrice(c.minOrderPaise)}`}{" "}
              · {c.active ? "On" : "Off"}
            </p>
            <form
              action={saveCouponAction}
              className="mt-3 space-y-3"
              aria-label={`Edit ${c.code}`}
            >
              <input type="hidden" name="id" value={c.id} />
              <CouponFields c={c} prefix={c.id} />
              <button type="submit" className={BTN}>
                Save
              </button>
            </form>
            <div className="mt-3 flex gap-2">
              <form action={toggleCouponAction}>
                <input type="hidden" name="id" value={c.id} />
                <input
                  type="hidden"
                  name="active"
                  value={c.active ? "false" : "true"}
                />
                <button type="submit" className={BTN}>
                  {c.active ? "Turn off" : "Turn on"}
                </button>
              </form>
              <form action={deleteCouponAction}>
                <input type="hidden" name="id" value={c.id} />
                <button
                  type="submit"
                  className={BTN}
                  aria-label={`Delete ${c.code}`}
                >
                  Delete
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
