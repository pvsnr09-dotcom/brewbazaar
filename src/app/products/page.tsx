import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CatalogFilterForm } from "@/components/catalog-filters";
import { ProductCard } from "@/components/product-card";
import { ProductGrid, ProductGridSkeleton } from "@/components/product-grid";
import {
  type CatalogFilters,
  catalogQueryString,
  filterChips,
  hasActiveFilters,
  parseCatalogParams,
  withPage,
} from "@/lib/catalog-params";
import { productTypeLabel, roastLevelLabel } from "@/lib/labels";
import { getCatalogFilterOptions, searchCatalog } from "@/server/catalog";

export const metadata: Metadata = {
  title: "Shop teas & coffees",
  description:
    "Browse BrewBazaar's loose-leaf teas and freshly roasted coffees by origin, taste notes and roast, in 100 g and 250 g packs.",
};

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  // The heading is static and ships in the prerendered shell; filters and results depend on the
  // URL (request data), so they stream in behind the boundary and never run at build time.
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-semibold sm:text-4xl">
        Teas &amp; coffees
      </h1>
      <Suspense
        fallback={
          <div className="mt-6">
            <ProductGridSkeleton />
          </div>
        }
      >
        <Catalog searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Catalog({
  searchParams,
}: Pick<PageProps<"/products">, "searchParams">) {
  const parsed = parseCatalogParams(await searchParams);
  const options = await getCatalogFilterOptions();
  // Countries match case-insensitively against the database spelling; unknown ones are dropped.
  const canonical = new Map(options.countries.map((c) => [c.toLowerCase(), c]));
  const filters: CatalogFilters = {
    ...parsed,
    origins: parsed.origins
      .map((o) => canonical.get(o.toLowerCase()))
      .filter((o): o is string => Boolean(o))
      .sort(),
  };
  const result = await searchCatalog(filters);
  const active = hasActiveFilters(filters);
  const chips = filterChips(filters, {
    type: productTypeLabel,
    roast: roastLevelLabel,
  });

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-[15rem_1fr]">
      <CatalogFilterForm filters={filters} options={options} />

      <section aria-label="Results" className="min-w-0">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <p
            data-testid="product-count"
            className="mr-2 text-brown-muted"
            aria-live="polite"
          >
            {active
              ? `${result.total} ${result.total === 1 ? "result" : "results"}`
              : `${result.total} ${result.total === 1 ? "product" : "teas and coffees"}`}
          </p>
          {chips.map((chip) => (
            <Link
              key={chip.key}
              href={chip.href}
              data-testid="filter-chip"
              aria-label={`Remove filter: ${chip.label}`}
              className="inline-flex min-h-11 items-center gap-1 rounded-full bg-cream-deep px-4 text-sm hover:bg-line focus-visible:outline-2 focus-visible:outline-brown"
            >
              {chip.label}
              <span aria-hidden="true">×</span>
            </Link>
          ))}
          {active && (
            <Link
              href="/products"
              data-testid="clear-all"
              className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-brown"
            >
              Clear all
            </Link>
          )}
        </div>

        {result.total === 0 ? (
          <EmptyState filtered={active} />
        ) : (
          <>
            <ProductGrid>
              {result.items.map((product, index) => (
                <li key={product.id}>
                  <ProductCard product={product} index={index} />
                </li>
              ))}
            </ProductGrid>
            <Pagination
              filters={filters}
              page={result.page}
              pageCount={result.pageCount}
            />
          </>
        )}
      </section>
    </div>
  );
}

function EmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div
      data-testid="empty-state"
      className="rounded-2xl border border-dashed border-line p-10 text-center"
    >
      <h2 className="font-display text-xl font-semibold">
        {filtered
          ? "No teas or coffees match these filters"
          : "No teas or coffees yet"}
      </h2>
      <p className="mt-2 text-brown-muted">
        {filtered
          ? "Try removing a filter or searching for something else."
          : "New arrivals are on their way."}
      </p>
      <Link
        href={filtered ? "/products" : "/"}
        data-testid="clear-filters"
        className="mt-4 inline-block font-medium underline underline-offset-4"
      >
        {filtered ? "Clear all filters" : "Back to the home page"}
      </Link>
    </div>
  );
}

function Pagination({
  filters,
  page,
  pageCount,
}: {
  filters: CatalogFilters;
  page: number;
  pageCount: number;
}) {
  if (pageCount <= 1) return null;
  const link =
    "rounded-full border border-line px-4 py-2 text-sm font-medium hover:bg-cream-deep";
  return (
    <nav
      aria-label="Pagination"
      className="mt-8 flex items-center justify-between gap-4"
    >
      {page > 1 ? (
        <Link
          href={`/products${catalogQueryString(withPage(filters, page - 1))}`}
          className={link}
        >
          ← Previous
        </Link>
      ) : (
        <span />
      )}
      <p className="text-sm text-brown-muted">
        Page {page} of {pageCount}
      </p>
      {page < pageCount ? (
        <Link
          href={`/products${catalogQueryString(withPage(filters, page + 1))}`}
          className={link}
        >
          Next →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
