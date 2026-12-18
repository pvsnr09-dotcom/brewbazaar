import Link from "next/link";

const LINK =
  "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown aria-[current=page]:bg-brown aria-[current=page]:text-cream";

/** Admin section links. Rendered only after the server confirmed the ADMIN role. */
export function AdminNav({
  current,
}: {
  current:
    | "dashboard"
    | "products"
    | "orders"
    | "price-alerts"
    | "expiry"
    | "coupons"
    | "tickets";
}) {
  const items = [
    { key: "dashboard", href: "/admin", label: "Dashboard" },
    { key: "products", href: "/admin/products", label: "Products" },
    { key: "orders", href: "/admin/orders", label: "Orders" },
    { key: "price-alerts", href: "/admin/price-alerts", label: "Price alerts" },
    { key: "expiry", href: "/admin/expiry", label: "Expiry" },
    { key: "coupons", href: "/admin/coupons", label: "Coupons" },
    { key: "tickets", href: "/admin/tickets", label: "Tickets" },
  ] as const;
  return (
    <nav aria-label="Admin" className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={item.key === current ? "page" : undefined}
          className={LINK}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
