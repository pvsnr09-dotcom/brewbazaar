import Form from "next/form";
import Link from "next/link";
import type { CatalogFilters } from "@/lib/catalog-params";
import { ROAST_LEVEL_VALUES, roastLevelLabel } from "@/lib/labels";
import type { FilterOptions } from "@/server/products";

const CHECK = "size-4 shrink-0 accent-brown";
const LEGEND = "text-sm font-semibold";

/**
 * GET form: works without JavaScript (plain navigation to /products?…) and, with JavaScript,
 * next/form turns submission into a client-side navigation. The URL is the single source of
 * truth, so results are shareable and survive a reload.
 */
export function CatalogFilterForm({
  filters,
  options,
}: {
  filters: CatalogFilters;
  options: FilterOptions;
}) {
  return (
    <details
      open
      className="rounded-2xl border border-line bg-white/60 p-4 lg:self-start"
      data-testid="filter-panel"
    >
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold lg:hidden">
        Filters
      </summary>
      <Form
        action="/products"
        className="space-y-5 lg:mt-0"
        data-testid="filter-form"
      >
        <div className="mt-3 lg:mt-0">
          <label htmlFor="filter-q" className={LEGEND}>
            Search
          </label>
          <input
            id="filter-q"
            name="q"
            type="search"
            defaultValue={filters.q ?? ""}
            placeholder="Name, origin or taste"
            data-testid="filter-q"
            className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-brown"
          />
        </div>

        <fieldset>
          <legend className={LEGEND}>Type</legend>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {[
              { value: "", label: "All" },
              { value: "TEA", label: "Tea" },
              { value: "COFFEE", label: "Coffee" },
            ].map((option) => (
              <label
                key={option.value || "all"}
                className="flex min-h-11 min-w-11 cursor-pointer items-center gap-2 pr-1"
              >
                <input
                  type="radio"
                  name="type"
                  value={option.value}
                  defaultChecked={(filters.type ?? "") === option.value}
                  data-testid={`filter-type-${option.value || "ALL"}`}
                  className={CHECK}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className={LEGEND}>Origin</legend>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm lg:grid-cols-1">
            {options.countries.map((country) => (
              <label
                key={country}
                className="flex min-h-11 min-w-11 cursor-pointer items-center gap-2 pr-1"
              >
                <input
                  type="checkbox"
                  name="origin"
                  value={country}
                  defaultChecked={filters.origins.includes(country)}
                  data-testid={`filter-origin-${country}`}
                  className={CHECK}
                />
                {country}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className={LEGEND}>Taste (all of)</legend>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            {options.tastes.map((note) => (
              <label
                key={note}
                className="flex min-h-11 min-w-11 cursor-pointer items-center gap-2 pr-1"
              >
                <input
                  type="checkbox"
                  name="taste"
                  value={note}
                  defaultChecked={filters.tastes.includes(note)}
                  data-testid={`filter-taste-${note}`}
                  className={CHECK}
                />
                {note}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className={LEGEND}>Roast (coffee)</legend>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm lg:grid-cols-1">
            {ROAST_LEVEL_VALUES.map((roast) => (
              <label
                key={roast}
                className="flex min-h-11 min-w-11 cursor-pointer items-center gap-2 pr-1"
              >
                <input
                  type="checkbox"
                  name="roast"
                  value={roast}
                  defaultChecked={filters.roasts.includes(roast)}
                  data-testid={`filter-roast-${roast}`}
                  className={CHECK}
                />
                {roastLevelLabel(roast)}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            data-testid="filter-submit"
            className="min-h-11 rounded-full bg-brown px-5 text-sm font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
          >
            Apply filters
          </button>
          <Link
            href="/products"
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-brown"
          >
            Clear all
          </Link>
        </div>
      </Form>
    </details>
  );
}
