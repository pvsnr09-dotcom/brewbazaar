# BrewBazaar

An online shop for loose-leaf tea and coffee, where shoppers choose by taste notes, origin and roast.

- **Live URL:** https://brewbazaar.vercel.app
- **GitHub:** https://github.com/pvsnr09-dotcom/brewbazaar

## Tech stack

- **Next.js 16** (App Router, Server Components, Cache Components / Partial Prerendering), TypeScript (strict), React 19
- **Tailwind CSS 4**
- **Prisma 6** ORM with committed migrations and database CHECK constraints
- **Zod** for validation
- **Vitest** (unit and integration tests) and **Playwright** (end-to-end tests)
- **autocannon** and **Lighthouse CI** for benchmarks
- **Vercel** for hosting (functions in `sin1`, Singapore) and **GitHub Actions** for CI

## Database

**Neon Postgres 18** in Singapore (`aws-ap-southeast-1`), next to the Vercel functions.

- `brewbazaar` is the production database. The app connects through Neon's pooled (PgBouncer) URL, and migrations use the direct URL.
- `brewbazaar_test` is used only by the integration tests and the benchmark scripts.

## Run locally

Requires Node.js 24 or later and npm.

1. **Install:** run `npm install`. The `postinstall` script runs `prisma generate`.
2. **Environment:** copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL`: pooled connection to `brewbazaar` (`pgbouncer=true&connection_limit=1`)
   - `DIRECT_URL`: direct connection to `brewbazaar` (used by Prisma Migrate)
   - `DATABASE_URL_TEST`: direct connection to `brewbazaar_test`
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`: the admin user the seed creates
3. **Migrate:** `npx prisma migrate deploy` applies the committed migrations. For schema changes during development, use `npm run db:migrate`.
4. **Seed:** the seed is safe to re-run, including on production, and never deletes anything.
   - `npm run db:seed` (default, create-only) creates missing products, packs and the admin user, and leaves existing rows unchanged.
   - `npx prisma db seed -- --sync` (or `SEED_SYNC=1`) also updates the text and prices of existing seeded products, but never stock or `isActive`.
5. **Images:** `npm run images:generate` regenerates `public/products/<slug>.svg` from the seed data.
6. **Develop:** `npm run dev`, then open http://localhost:3000.

## Tests

| Command                              | What it runs                                                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint` / `npm run typecheck` | ESLint, and TypeScript after `next typegen`                                                                                                    |
| `npm test`                           | Unit tests (`src/**/*.test.ts`); this is what CI runs                                                                                          |
| `npm run test:integration`           | `tests/integration` against `brewbazaar_test` only. It migrates, syncs the seed and resets fixtures, and refuses to run on any other database. |
| `npm run test:e2e`                   | Playwright end-to-end tests. Locally it builds and starts the app first; set `PLAYWRIGHT_BASE_URL` to test a deployed site instead.            |
| `npm run db:check-constraints`       | Proves the database CHECK constraints and the cart's unique index on the test database                                                         |

## Benchmarks

| Command                                          | What it measures                                                                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run bench:latency -- <url> [...] --p95 600` | p50/p95/p99 latency per URL: 3 warm-up requests, then 50 requests with 5 connections                                                           |
| `npm run bench:lighthouse`                       | Lighthouse (mobile, 3 runs) on `/` and `/products`, requiring performance ≥ 85 and accessibility ≥ 90. Set `LHCI_URL` to test a deployed site. |
| `npm run bench:seed`                             | Runs the seed twice on the test database; the data must be identical and each run ≤ 15 s                                                       |

Results are recorded in [docs/phase-1-report.md](docs/phase-1-report.md).

## Deployment

Vercel runs `npm run vercel-build` (`prisma generate && prisma migrate deploy && next build`). The project needs two environment variables, `DATABASE_URL` (pooled) and `DIRECT_URL` (direct). `vercel.json` pins the functions to `sin1`.

## Beyond the minimum

_To be filled in._

## Test list

_To be filled in._
