import Link from "next/link";
import { CartLink } from "@/components/cart-link";

const NAV_LINK =
  "inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-brown hover:bg-cream-deep sm:px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown";

export function SiteHeader() {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-6 sm:py-4">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center rounded-sm font-display text-xl font-semibold tracking-tight text-brown focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown sm:text-2xl"
        >
          BrewBazaar
        </Link>
        {/* Static on purpose: reading the session here would make every page request-time.
            Logged-out visitors to /account are sent to /login by the proxy; the cart count is a
            small client island (CartLink). */}
        <nav
          aria-label="Main"
          className="flex flex-wrap items-center gap-0.5 sm:gap-1"
        >
          <Link href="/products" className={NAV_LINK}>
            Products
          </Link>
          <Link
            href="/taste-match"
            // Not prefetched: it would add the quiz's code to every page load (Lighthouse TBT).
            prefetch={false}
            className={NAV_LINK}
            data-testid="nav-taste-match"
          >
            Taste match
          </Link>
          <Link href="/offers" className={NAV_LINK} data-testid="nav-offers">
            Offers
          </Link>
          <CartLink className={NAV_LINK} />
          <Link href="/account" className={NAV_LINK} data-testid="nav-account">
            Account
          </Link>
        </nav>
      </div>
    </header>
  );
}
