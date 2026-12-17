import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { ProductCard } from "@/components/product-card";
import { ProductGrid, ProductGridSkeleton } from "@/components/product-grid";
import { getCatalogProducts } from "@/server/catalog";

export const metadata: Metadata = {
  title: "Shop teas & coffees",
  description:
    "Browse BrewBazaar's loose-leaf teas and freshly roasted coffees by origin, taste notes and roast, in 100 g and 250 g packs.",
};

export default function ProductsPage() {
  // The heading is static and ships in the prerendered shell; the list streams in below it.
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-semibold sm:text-4xl">
        Teas &amp; coffees
      </h1>
      <div className="mt-6">
        <Suspense fallback={<ProductGridSkeleton />}>
          <ProductCatalog />
        </Suspense>
      </div>
    </div>
  );
}

async function ProductCatalog() {
  // io() ends prerendering here, so the build never queries the database (CI builds with a dummy
  // DATABASE_URL). At request time the read below is served from the "use cache" entry in
  // getCatalogProducts (tag "products"), refreshed every minute or when an admin saves.
  await io();
  const products = await getCatalogProducts();

  if (products.length === 0) {
    return (
      <div
        data-testid="empty-state"
        className="rounded-2xl border border-dashed border-line p-10 text-center"
      >
        <h2 className="font-display text-xl font-semibold">
          No teas or coffees yet
        </h2>
        <p className="mt-2 text-brown-muted">
          New arrivals are on their way. Please check back soon.
        </p>
        <Link
          href="/"
          className="mt-4 inline-block font-medium underline underline-offset-4"
        >
          Back to the home page
        </Link>
      </div>
    );
  }

  return (
    <>
      <p data-testid="product-count" className="mb-6 text-brown-muted">
        {products.length}{" "}
        {products.length === 1 ? "product" : "teas and coffees"}
      </p>
      <ProductGrid>
        {products.map((product, index) => (
          <li key={product.id}>
            <ProductCard product={product} index={index} />
          </li>
        ))}
      </ProductGrid>
    </>
  );
}
