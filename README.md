# BrewBazaar

An online shop for loose-leaf tea and coffee, where shoppers choose by taste notes, origin and roast.

- **Live URL:** https://brewbazaar.vercel.app
- **GitHub:** https://github.com/pvsnr09-dotcom/brewbazaar

## Tech stack

- **Next.js 16** (App Router, Server Components, Cache Components / Partial Prerendering), TypeScript (strict), React 19
- **Tailwind CSS 4**
- **Prisma 6** ORM with committed migrations and database CHECK constraints
- **Zod** for validation
- **Hand-rolled database sessions** for auth: bcryptjs (cost 10), HMAC-hashed session tokens, Postgres rate limits
- **Vitest** (unit and integration tests) and **Playwright** (end-to-end tests)
- **autocannon** and **Lighthouse CI** for benchmarks
- **Vercel** for hosting (functions in `sin1`, Singapore) and **GitHub Actions** for CI

## Database

**Neon Postgres 18** in Singapore (`aws-ap-southeast-1`), next to the Vercel functions.

- `brewbazaar` is the production database. The app connects through Neon's pooled (PgBouncer) URL, and migrations use the direct URL.
- `brewbazaar_test` is used by the integration tests, local E2E runs and the benchmark scripts.

## Accounts and auth

- **Sign up, log in, log out** at `/signup` and `/login`, and the log-out button on `/account`. The forms call `POST /api/auth/signup`, `POST /api/auth/login` and `POST /api/auth/logout`. `GET /api/auth/me` returns the current user.
- **Sessions:** a random token lives in the `bb_session` cookie (HttpOnly, SameSite=Lax, and Secure on HTTPS; 7 days). The database stores only `HMAC-SHA256(AUTH_SECRET, token)`. Logging out deletes the row, so a copied cookie stops working at once.
- **Passwords:** bcryptjs, cost 10, 8–72 bytes. `passwordHash` is left out of every Prisma query by default and never appears in a response; automated tests check this.
- **No user enumeration on login:** an unknown email and a wrong password get the same 401, and take the same bcrypt time.
- **Rate limits** are stored in Postgres, so every server instance shares them:
  - 5 failed logins per email per 15 min
  - 20 failed logins per IP per 15 min
  - 10 sign-ups per IP per hour

  Successful logins are never throttled.

- **Roles:**
  - Sign-up always creates a `USER`; the `ADMIN` comes from the seed (`ADMIN_EMAIL` / `ADMIN_PASSWORD`).
  - When logged out, `/cart`, `/checkout`, `/orders`, `/account` and `/admin` redirect to `/login?next=…`.
  - A `USER` on `/admin` gets a real 404, and the admin API (`GET /api/admin/summary`) returns 401 when logged out and 403 for a `USER`.
  - The proxy (`src/proxy.ts`) only does the quick first check. Every page and route checks the session and role again on the server.

## Run locally

Requires Node.js 24 or later and npm.

1. **Install:** run `npm install`. The `postinstall` script runs `prisma generate`.
2. **Environment:** copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL`: pooled connection to `brewbazaar` (`pgbouncer=true&connection_limit=1`)
   - `DIRECT_URL`: direct connection to `brewbazaar` (used by Prisma Migrate)
   - `DATABASE_URL_TEST`: direct connection to `brewbazaar_test`
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`: the admin user the seed creates
   - `AUTH_SECRET`: at least 32 random characters, e.g. `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Changing it logs everyone out.
3. **Migrate:** `npx prisma migrate deploy` applies the committed migrations. For schema changes during development, run `prisma migrate dev` against the **test** database only, with `DATABASE_URL` and `DIRECT_URL` both set to `DATABASE_URL_TEST`.
4. **Seed:** the seed is safe to re-run, including on production, and never deletes anything.
   - `npm run db:seed` (default, create-only) creates missing products, packs and the admin user, and leaves existing rows unchanged.
   - `npx prisma db seed -- --sync` (or `SEED_SYNC=1`) also updates the text and prices of existing seeded products, but never stock or `isActive`.
5. **Images:** `npm run images:generate` regenerates `public/products/<slug>.svg` from the seed data.
6. **Develop:** `npm run dev`, then open http://localhost:3000.

## Tests

| Command                              | What it runs                                                                                                                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint` / `npm run typecheck` | ESLint, and TypeScript after `next typegen`                                                                                                                                                                                                |
| `npm test`                           | Unit tests (`src/**/*.test.ts`, `scripts/**/*.test.ts`); this is what CI runs                                                                                                                                                              |
| `npm run test:integration`           | `tests/integration` (catalogue and auth route handlers) against `brewbazaar_test` only. It migrates, syncs the seed and resets fixtures and test accounts, and refuses to run on any other database.                                       |
| `npm run test:e2e`                   | Playwright end-to-end tests. Locally it builds and starts the app **on the test database**. With `PLAYWRIGHT_BASE_URL` it tests a deployed site instead; the only accounts it creates are `e2e+…@example.com`, which the teardown deletes. |
| `npm run db:check-constraints`       | Proves the database CHECK constraints, unique indexes and foreign keys on the test database                                                                                                                                                |

## Benchmarks

| Command                                                                       | What it measures                                                                                                                                                           |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run bench:latency -- <url> [...] --p95 600 [--method POST --body '{…}']` | p50/p95/p99 latency per URL: 3 warm-up requests, then 50 requests with 5 connections. The body is never printed.                                                           |
| `npm run bench:login -- <base-url> --p95 500`                                 | Login latency. It creates a throwaway `bench+…@example.com` user in the database, benchmarks successful logins, then deletes the user. `localhost` uses the test database. |
| `npm run bench:lighthouse`                                                    | Lighthouse (mobile, 3 runs) on `/` and `/products`, requiring performance ≥ 85 and accessibility ≥ 90. Set `LHCI_URL` to test a deployed site.                             |
| `npm run bench:seed`                                                          | Runs the seed twice on the test database; the data must be identical and each run ≤ 15 s                                                                                   |

Results are recorded in [docs/phase-1-report.md](docs/phase-1-report.md) and [docs/phase-2-report.md](docs/phase-2-report.md).

## Deployment

Vercel runs `npm run vercel-build` (`prisma generate && prisma migrate deploy && next build`), so each deploy applies new migrations to production. The project needs three environment variables, all stored as sensitive:

- `DATABASE_URL` (pooled)
- `DIRECT_URL` (direct)
- `AUTH_SECRET`

`vercel.json` pins the functions to `sin1`.

## Beyond the minimum

_To be filled in (Phase 7 extras)._

## Test list

Checked by the automated tests as of Phase 2. **Live** means the E2E suite against https://brewbazaar.vercel.app; **test DB** means the integration tests on `brewbazaar_test`. Items marked _wrong use_ check that misuse is refused.

| #   | Check                                                                                                                 | Checked on     | Result |
| --- | --------------------------------------------------------------------------------------------------------------------- | -------------- | ------ |
| 1   | The product list shows 30 teas and coffees from the database                                                          | Live           | Pass   |
| 2   | An unknown product address shows "Page not found" with a 404 status (_wrong use_)                                     | Live           | Pass   |
| 3   | Sign up, log out, and log back in with the same email and password                                                    | Live           | Pass   |
| 4   | Logging in with a wrong password shows one generic message that doesn't reveal whether the email exists (_wrong use_) | Live           | Pass   |
| 5   | Signing up again with an email that's already registered is refused (_wrong use_)                                     | Test DB        | Pass   |
| 6   | Opening `/cart`, `/checkout`, `/orders` or `/account` while logged out goes to the login page (_wrong use_)           | Live           | Pass   |
| 7   | A normal user typing `/admin` gets "Page not found" (404), and the admin API answers 403 (_wrong use_)                | Live           | Pass   |
| 8   | After logging out, the old session cookie no longer works (_wrong use_)                                               | Live           | Pass   |
| 9   | Password hashes never appear in any auth or account response                                                          | Live + test DB | Pass   |
| 10  | Too many failed logins for one email are blocked for 15 minutes, even with the right password (_wrong use_)           | Test DB        | Pass   |
