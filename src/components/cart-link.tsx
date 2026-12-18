"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CART_CHANGED_EVENT, readCartCount } from "@/lib/cart-events";

/**
 * "Cart" link with the item count. The count is fetched in the browser from /api/cart/count
 * instead of reading the session in the root layout: reading cookies there would make every page,
 * including "/", request-time. It refreshes on page load (login and logout are full page loads),
 * after cart changes in this tab (CART_CHANGED_EVENT) and when the window regains focus (changes
 * made in another tab). It doesn't use usePathname(): on dynamic routes that is request data and
 * would need its own Suspense boundary.
 */
export function CartLink({ className }: { className: string }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetch("/api/cart/count", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : { count: 0 }))
        .then((body: unknown) => {
          if (!cancelled) setCount(readCartCount(body));
        })
        .catch(() => {
          // Offline or a transient error: keep the last known count.
        });
    };
    load();
    window.addEventListener(CART_CHANGED_EVENT, load);
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      window.removeEventListener(CART_CHANGED_EVENT, load);
      window.removeEventListener("focus", load);
    };
  }, []);

  return (
    <Link href="/cart" className={className} data-testid="nav-cart">
      {/* The visible text is part of the accessible name ("Cart 2 items"), as WCAG 2.5.3 asks. */}
      Cart
      {count > 0 && (
        <>
          {" "}
          <span
            data-testid="cart-count"
            className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-coffee px-1.5 text-xs font-semibold text-cream"
          >
            {count}
          </span>
          <span className="sr-only"> item{count === 1 ? "" : "s"}</span>
        </>
      )}
    </Link>
  );
}
