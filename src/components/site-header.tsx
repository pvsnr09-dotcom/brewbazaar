import Link from "next/link";
import { CartLink } from "@/components/cart-link";

const NAV_LINK =
  "rounded-full px-4 py-2 text-sm font-medium text-brown hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown";

export function SiteHeader() {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link
          href="/"
          className="rounded-sm font-display text-2xl font-semibold tracking-tight text-brown focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
        >
          BrewBazaar
        </Link>
        {/* Static on purpose: reading the session here would make every page request-time.
            Logged-out visitors to /account are sent to /login by the proxy; the cart count is a
            small client island (CartLink). */}
        <nav aria-label="Main" className="flex items-center gap-1">
          <Link href="/products" className={NAV_LINK}>
            Products
          </Link>
          <CartLink className={`inline-flex items-center ${NAV_LINK}`} />
          <Link href="/account" className={NAV_LINK} data-testid="nav-account">
            Account
          </Link>
        </nav>
      </div>
    </header>
  );
}
