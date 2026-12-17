import Link from "next/link";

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
        <nav aria-label="Main">
          <Link
            href="/products"
            className="rounded-full px-4 py-2 text-sm font-medium text-brown hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
          >
            Products
          </Link>
        </nav>
      </div>
    </header>
  );
}
