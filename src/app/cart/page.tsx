import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { CartLineControls } from "@/components/cart-line-controls";
import { BlockSkeleton, PageShell } from "@/components/page-shell";
import { lineProblemMessage } from "@/lib/cart-rules";
import { grindLabel } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { requireUser } from "@/server/auth/current-user";
import { getCart } from "@/server/cart";
import {
  checkCartCoupon,
  getCartCouponCode,
  listCoupons,
} from "@/server/coupons";
import { CouponBox } from "@/components/coupon-box";
import { couponLabel } from "@/lib/coupons";

export const metadata: Metadata = { title: "Your cart" };

export default function CartPage({ searchParams }: PageProps<"/cart">) {
  return (
    <PageShell title="Your cart">
      <Suspense fallback={<BlockSkeleton label="Loading your cart…" />}>
        <CartContents searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function CartContents({
  searchParams,
}: Pick<PageProps<"/cart">, "searchParams">) {
  // Server-side check (the proxy's cookie check is only optimistic).
  const user = await requireUser("/cart");
  const [cart, query, couponCode, offers] = await Promise.all([
    getCart(user.id),
    searchParams,
    getCartCouponCode(user.id),
    listCoupons(true),
  ]);
  const coupon = couponCode
    ? await checkCartCoupon(couponCode, cart.subtotalPaise)
    : null;
  const discountPaise = coupon?.ok ? coupon.discountPaise : 0;
  const emptyCartNotice = query.notice === "empty-cart";

  if (cart.lines.length === 0) {
    return (
      <div className="space-y-4" data-testid="cart-page">
        {emptyCartNotice && (
          <p
            role="status"
            data-testid="cart-notice"
            className="rounded-xl border border-coffee/40 bg-coffee/10 p-4 text-sm"
          >
            Your cart is empty, so there&apos;s nothing to check out yet.
          </p>
        )}
        <div
          data-testid="cart-empty"
          className="rounded-2xl border border-dashed border-line p-8 text-center"
        >
          <p className="text-lg font-semibold">Your cart is empty.</p>
          <Link
            href="/products"
            className="mt-4 inline-block rounded-full bg-brown px-6 py-2.5 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
          >
            Browse teas &amp; coffees
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="cart-page">
      <ul className="divide-y divide-line rounded-2xl border border-line bg-white/60">
        {cart.lines.map((line) => {
          const label = `${line.productName}, ${line.sizeGrams} g${line.grind ? `, ${grindLabel(line.grind)}` : ""}`;
          return (
            <li
              key={line.id}
              data-testid="cart-line"
              className="grid gap-4 p-4 sm:grid-cols-[96px_1fr_auto]"
            >
              <Image
                src={line.imageUrl}
                alt=""
                width={96}
                height={72}
                unoptimized
                className="h-auto w-24 rounded-lg border border-line"
              />
              <div className="space-y-1">
                <Link
                  href={`/products/${line.slug}`}
                  data-testid="line-name"
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  {line.productName}
                </Link>
                <p className="text-sm text-brown-muted" data-testid="line-pack">
                  {line.sizeGrams} g
                  {line.grind && <> · {grindLabel(line.grind)}</>}
                </p>
                <p className="text-sm" data-testid="line-unit-price">
                  {formatPrice(line.unitPricePaise)} each
                </p>
                {line.problem && (
                  <p
                    role="alert"
                    data-testid="line-problem"
                    className="text-sm font-medium text-coffee"
                  >
                    {lineProblemMessage(line.problem)}
                  </p>
                )}
                <CartLineControls
                  itemId={line.id}
                  quantity={line.quantity}
                  max={line.stock}
                  productLabel={label}
                />
              </div>
              <p
                className="font-semibold sm:text-right"
                data-testid="line-total"
              >
                {formatPrice(line.lineTotalPaise)}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col items-end gap-3">
        <p className="text-lg">
          Subtotal ({cart.itemCount} item{cart.itemCount === 1 ? "" : "s"}):{" "}
          <span className="font-semibold" data-testid="cart-subtotal">
            {formatPrice(cart.subtotalPaise)}
          </span>
        </p>
        <CouponBox
          applied={couponCode}
          chips={offers.map((o) => ({
            code: o.code,
            label: couponLabel(o.type, o.value),
          }))}
        />
        {coupon && !coupon.ok && (
          <p
            role="alert"
            className="text-sm text-coffee"
            data-testid="coupon-problem"
          >
            {coupon.message}
          </p>
        )}
        {discountPaise > 0 && (
          <>
            <p className="text-sm">
              Discount ({couponCode}):{" "}
              <span className="font-semibold" data-testid="cart-discount">
                −{formatPrice(discountPaise)}
              </span>
            </p>
            <p className="text-lg">
              Total:{" "}
              <span className="font-semibold" data-testid="cart-total">
                {formatPrice(cart.subtotalPaise - discountPaise)}
              </span>
            </p>
          </>
        )}
        {cart.hasProblems ? (
          <p className="text-sm text-coffee" data-testid="checkout-blocked">
            Fix the highlighted items to check out.
          </p>
        ) : (
          <Link
            href="/checkout"
            data-testid="checkout-link"
            className="rounded-full bg-brown px-8 py-3 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
          >
            Check out
          </Link>
        )}
      </div>
    </div>
  );
}
