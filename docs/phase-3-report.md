# Phase 3 report: catalogue search, filters and product page

Measured on 2026-12-18.

- **Local:** Windows 11 laptop in India, production build (`next build` + `next start`) against the **test** database `brewbazaar_test` on Neon Postgres 18 in Singapore (about 65 ms round trip).
- **Production:** https://brewbazaar.vercel.app (Vercel `sin1`, next to the Neon database `brewbazaar`), measured from the same laptop.

Vercel still isn't connected to GitHub (checked with the CLI at the start of the phase), so production was deployed with `vercel deploy --prod` after the pushes. The build log shows migration `20261217194651_product_origin_countries` applied.

## What was built

- **Search and filters in the URL** (`/products?q=&type=&origin=&taste=&roast=&page=`):
  - `q` searches name, origin, description and taste notes, case-insensitive. Each word must match somewhere (AND of words, OR of fields).
  - `type` is `TEA` or `COFFEE`.
  - `origin` (multi) matches by country, and a product matches if it comes from **any** chosen country.
  - `taste` (multi) requires **all** chosen notes. "Floral + honey" narrows the list, which is what a shopper choosing by taste expects; "any" would widen it with every extra note.
  - `roast` (multi, coffee only) is dropped when `type=TEA`.
  - Every value goes through Zod one at a time, and invalid values are dropped rather than failing the page: `?type=JUICE&taste=bogus&page=-3` renders all 30 products with 200. `q` is limited to letters, digits, spaces, `'`, `&` and `-`, at most 60 characters.
- **Origin by country** (PLAN.md note): a derived `origin_countries text[]` column with a GIN index. The value is the text before the first comma, split on `&`, so "India & Brazil" matches both countries.
  - The migration is additive and backfills existing rows with one `UPDATE`.
  - The seed keeps it in sync, using the same function as the app (`src/lib/origin.ts`). Phase 5 admin saves will use it too.
  - Filter options (countries, taste notes) come from the database, so a new origin appears in the filter without a code change.
- **Filter UI:**
  - a GET form (`next/form`) that works without JavaScript
  - active-filter chips that each remove one filter, and a "Clear all" link
  - a result count, pagination at 48 per page, and an empty state with a clear-filters link
- **Caching:**
  - Each normalised filter set is cached separately (`"use cache"` with the filters as arguments, `cacheLife("minutes")`, tag `products`).
  - Nothing runs at build time: the catalogue sits inside a Suspense boundary that reads `searchParams`.
  - Admin saves in Phase 5 will expire the `products` tag.
- **Product page** `/products/[slug]`:
  - type badge, origin, taste notes, roast level (coffee), description and image
  - a **brewing guide**: water in ml, temperature in °C, and steeping time as "3 min" or "2 min 30 s"
  - a pack-size radio group that changes the price and the stock state ("In stock", "Only N left" at 5 or fewer, "Out of stock"). Out-of-stock packs are disabled, and the 100 g pack is preselected if it's in stock, otherwise the first pack that is.
  - a grind radio group for coffee only, with **no default**. Add to cart stays disabled with a visible hint until a grind is picked. Tea has no grind selector.
  - Add to cart exists, but in Phase 3 it only shows a message; Phase 4 wires it to the cart.
- **Price and stock freshness (decision):** the product's descriptive fields are cached (tag `product:<slug>` and `products`), but **price and stock are read uncached on every request** (`getProductPacks`). The cached content lives in memory per server instance on Vercel, and a tag expiry from a checkout on one instance doesn't reliably reach the others. A stale "In stock" after a purchase would be a correctness bug, while the uncached read is one indexed query of two rows. Phase 4 checkout will still expire the tags so the catalogue's "Sold out" badge catches up.

## Results

| Check                                | Command                                                                                       | Threshold                      | Local                                                                                                      | Production                                                                                                     | Pass/fail                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Lint                                 | `npm run lint`                                                                                | 0 errors                       | 0 errors, 0 warnings                                                                                       | CI green                                                                                                       | PASS                                                             |
| Typecheck                            | `npm run typecheck`                                                                           | 0 errors                       | 0 errors                                                                                                   | CI green                                                                                                       | PASS                                                             |
| Unit tests                           | `npm test`                                                                                    | all pass                       | 204/204 (37 new: param parsing incl. bad values, country derivation, brew time, stock state)               | CI green                                                                                                       | PASS                                                             |
| Integration tests                    | `npm run test:integration`                                                                    | all pass                       | 42/42 (13 new: each filter, combinations, `q`, bad params, backfill)                                       | n/a (test DB only)                                                                                             | PASS                                                             |
| Build without a database             | `DATABASE_URL=… DIRECT_URL=postgresql://ci:ci@localhost:5432/ci npm run build`                | builds, no DB access           | builds; 0 Prisma or connection lines; `/` static, `/products` partial prerender                            | CI green                                                                                                       | PASS                                                             |
| DB constraints                       | `npm run db:check-constraints`                                                                | all pass                       | 19/19                                                                                                      | n/a                                                                                                            | PASS                                                             |
| Seed idempotent                      | `npm run bench:seed`                                                                          | identical data, ≤ 15 s per run | identical; both runs well under 15 s                                                                       | n/a                                                                                                            | PASS                                                             |
| E2E                                  | `npm run test:e2e`                                                                            | all pass, 0 leftovers          | 27/27; teardown left 0 e2e users, products, orders and sessions                                            | 27/27 against the live URL; teardown left 0 e2e users, products, orders and sessions                           | PASS                                                             |
| **Gate: filter p95, 1,000 products** | `bench:filters -- seed`, then `bench:latency` on 6 filter URLs, then `bench:filters -- clean` | p95 < 300 ms                   | 1,030 products: p95 214, 142, 188, 169, 144, 118 ms (HTTP, concurrency 5); uncached query alone p95 239 ms | n/a (PLAN.md defines the gate on a local production build)                                                     | **PASS**                                                         |
| Filter latency in production (extra) | `bench:latency` on 5 filter URLs                                                              | p95 < 300 ms (same target)     | n/a                                                                                                        | client p95 335–734 ms (p50 188–223); Vercel's own function p95 140 ms                                          | FAIL from this laptop; server side PASS (see Findings)           |
| Phase 1 latency re-check             | `bench:latency -- / /products /products/assam-ctc /api/health --p95 600`                      | p95 < 600 ms                   | covered by Phase 2 re-check                                                                                | `/` 143, `/products` 385, `/products/assam-ctc` 725 (p50 179), `/api/health` 309 ms                            | 3 PASS, product page FAIL from this laptop (see Findings)        |
| Lighthouse (mobile, 3 runs, median)  | `npm run bench:lighthouse` / `LHCI_URL=… npm run bench:lighthouse`                            | performance ≥ 85, a11y ≥ 90    | `/` 97/100, `/products` 92/100, `/products/darjeeling-first-flush` 98/100                                  | `/` 98/100, `/products` 91/100, `/products/darjeeling-first-flush` **83**/100 (repeat runs: medians 89 and 88) | `/` and `/products` PASS; product page borderline (see Findings) |

## Findings and fixes

### The filter benchmark first failed locally: a 300 KB RSC payload (fixed)

The first local HTTP run of the 1,000-product benchmark gave p95 333–440 ms. The database query alone was fine (p95 239 ms uncached), so the time went into rendering. A full page of 48 cards was 408 KB of HTML, 303 KB of which was the React Server Components payload: every card's markup was serialised twice, once as HTML and once as RSC.

**Fix:** `ProductCard` became a small client component. The RSC payload now carries only each card's data, and React renders the markup from it. The page dropped to 225 KB (RSC 116 KB), and p95 fell to 118–214 ms on all 6 filter URLs. The card's HTML, test ids and accessibility are unchanged.

### Production filter and product-page latency from this laptop: the network, not the server

The production runs from this laptop failed the 300 ms filter target (p95 335–734 ms) and the 600 ms product-page target once (725 ms), while the median stayed around 180–220 ms. The evidence points to the network between India and Singapore, not the app:

- **Vercel's own function timings** for the same 10 minutes: `/products` p50 62 / p95 140 / p99 168 ms (333 invocations, 0 cold starts, 0 errors), and `/products/[slug]` p50 47 / p95 62 ms.
- **Baseline for a static page** that never touches the app server (`/`, served from Vercel's edge): TCP connect 47–84 ms, TLS 142–183 ms, first byte 199–252 ms. Every new connection costs 200 ms or more before the app sees the request.
- The slow requests are the ones that open a new connection, so the tail depends on how often autocannon's 5 connections get reset, not on the filter.

PLAN.md defines the Phase 3 gate on a local production build with 1,000 products, and that passes. I didn't change the threshold. I'm recording the production client numbers as measured, and server time is well inside the target.

### Lighthouse on the product page in production: borderline, driven by Total Blocking Time

The formal production run gave the product page a median performance score of 83 (runs: 98, 78, 83), under the 85 target. Two repeat 3-run sets gave medians of 89 (`darjeeling-first-flush`) and 88 (`kenya-aa`). Locally the same page scores 98.

- LCP is 1.4–1.7 s and CLS is 0 in every run. The swing comes from **Total Blocking Time** (154–962 ms for the same page), which Lighthouse computes from main-thread work on this laptop multiplied by its 4× CPU slowdown.
- The page's own JavaScript is small: a 19 KB chunk for the pack and grind selectors plus the framework chunks every page shares. No validation library or other heavy dependency is in the client bundle, and the HTML is 30 KB.
- The product image is already eager with high fetch priority. It can't be in the static shell, because product data comes from the database and the build must not touch it.

This page isn't part of the Phase 1 or Phase 3 gates. Phase 6 measures Lighthouse on all key pages, so I'll revisit it there with more runs.

### Smaller fixes during the phase

- **Card badges overflowed** at 4 columns once the filter sidebar was added. The grid is now 1/2/3 columns, and badges don't shrink.
- **Local Lighthouse used the production database**, which didn't have the new column yet. Local runs of `bench:lighthouse` now use the test database, the same as E2E.
- **A wrong integration expectation:** "cardamom" also appears in Coorg's description, so a search for it correctly returns Coorg and Masala Chai.

## Live E2E hygiene (new in this phase)

- Global setup creates the test users (`e2e+<stamp>-<role>@example.com`, role USER, bcryptjs cost 10) and a test product (`e2e-<stamp>-coffee`, its own stock) **directly in the database**. Tests log in through `POST /api/auth/login`.
- Only one test signs up through the UI, so a live run stays well under the sign-up limit of 10 per IP per hour.
- Teardown deletes the e2e users' orders first (orders block user deletion), then the users (sessions cascade), then `e2e-` products. It prints what's left: after the live run, **e2e users 0, e2e products 0, e2e orders 0, e2e sessions 0**.

## Phase 3 exit gate

| Gate item                                                                                                                 | Status | Evidence                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------ |
| Filter p95 < 300 ms with 1,000 synthetic products (generated into the test DB; measured against a local production build) | PASS   | p95 118–214 ms on 6 filter URLs with 1,030 products; bench products deleted afterwards (1,000 removed) |
| All tests above pass; CI green                                                                                            | PASS   | Unit 204/204, integration 42/42, E2E 27/27 locally and live; CI green for every pushed Phase 3 commit  |
