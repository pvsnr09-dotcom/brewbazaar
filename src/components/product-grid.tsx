import type { ReactNode } from "react";

/** Responsive catalogue grid: 1 / 2 / 3 / 4 columns. Shared by the list and its skeleton. */
export const GRID_CLASSES =
  "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

export function ProductGrid({ children }: { children: ReactNode }) {
  return (
    <ul data-testid="product-grid" className={GRID_CLASSES}>
      {children}
    </ul>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div role="status" aria-live="polite" data-testid="product-grid-skeleton">
      <span className="sr-only">Loading teas and coffees…</span>
      <div
        className="mb-6 h-5 w-48 animate-pulse rounded bg-cream-deep"
        aria-hidden="true"
      />
      <ul className={GRID_CLASSES} aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <li
            key={i}
            className="overflow-hidden rounded-2xl border border-line bg-white/60"
          >
            <div className="aspect-[4/3] animate-pulse bg-cream-deep" />
            <div className="space-y-3 p-4">
              <div className="h-5 w-3/4 animate-pulse rounded bg-cream-deep" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-cream-deep" />
              <div className="flex gap-1.5">
                <div className="h-5 w-14 animate-pulse rounded-full bg-cream-deep" />
                <div className="h-5 w-14 animate-pulse rounded-full bg-cream-deep" />
                <div className="h-5 w-14 animate-pulse rounded-full bg-cream-deep" />
              </div>
              <div className="h-5 w-24 animate-pulse rounded bg-cream-deep" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
