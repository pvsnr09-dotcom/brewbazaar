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
  - When logged out, `/cart`, `/checkout`, `/orders`, `/account`, `/subscribe` and `/admin` redirect to `/login?next=…`.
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
| `npm run test:integration`           | `tests/integration` (route handlers and services, with the AI stubbed) against `brewbazaar_test` only. It migrates, syncs the seed and resets fixtures and test accounts, and refuses to run on any other database.                        |
| `npm run test:e2e`                   | Playwright end-to-end tests. Locally it builds and starts the app **on the test database**. With `PLAYWRIGHT_BASE_URL` it tests a deployed site instead; the only accounts it creates are `e2e+…@example.com`, which the teardown deletes. |
| `npm run db:check-constraints`       | Proves the database CHECK constraints, unique indexes and foreign keys on the test database                                                                                                                                                |

## Benchmarks

| Command                                                                       | What it measures                                                                                                                                                              |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run bench:latency -- <url> [...] --p95 600 [--method POST --body '{…}']` | p50/p95/p99 latency per URL: 3 warm-up requests, then 50 requests with 5 connections. The body is never printed.                                                              |
| `npm run bench:login -- <base-url> --p95 500`                                 | Login latency. It creates a throwaway `bench+…@example.com` user in the database, benchmarks successful logins, then deletes the user. `localhost` uses the test database.    |
| `npm run bench:lighthouse`                                                    | Lighthouse (mobile, 3 runs) on `/`, `/products`, a tea page and a coffee page, requiring performance ≥ 85 and accessibility ≥ 90. Set `LHCI_URL` to test a deployed site.     |
| `npm run bench:seed`                                                          | Runs the seed twice on the test database; the data must be identical and each run ≤ 15 s                                                                                      |
| `npm run bench:checkout -- latency <base-url>`                                | Checkout latency with throwaway `bench+…@example.com` users and an `e2e-` product, deleted afterwards. `race` mode checks that concurrent checkouts never oversell.           |
| `npm run bench:reviews -- <base-url>`                                         | Saves a 3rd review and loads the product page while the AI summary is generated: proves the page is never blocked                                                             |
| `npm run gate:cron -- <base-url>`                                             | Cron idempotency: a due `e2e-` subscription, the cron called without the secret (401) and twice with `CRON_SECRET` from `.env` (never printed); expects exactly one order     |
| `npm run ai:gates -- summaries` / `taste`                                     | Real-model gates (10 fixed review sets incl. a prompt injection; taste-match p95 and invalid picks) with cost. Needs `ANTHROPIC_API_KEY` and `AI_MODEL`; exits 2 without them |

Results are recorded in the phase reports, [docs/phase-1-report.md](docs/phase-1-report.md) to [docs/phase-7-report.md](docs/phase-7-report.md).

## Deployment

Vercel runs `npm run vercel-build` (`prisma generate && prisma migrate deploy && next build`), so each deploy applies new migrations to production. The project's environment variables are all stored as sensitive:

- `DATABASE_URL` (pooled)
- `DIRECT_URL` (direct)
- `AUTH_SECRET`
- `CRON_SECRET`: the daily subscription cron sends it as `Authorization: Bearer …`; without it the cron route answers 401
- `ANTHROPIC_API_KEY` and `AI_MODEL` (optional): without them AI is off. No review summary is shown, and the taste match uses its labelled rule-based fallback.

`vercel.json` pins the functions to `sin1` and schedules the cron (`/api/cron/subscriptions`, daily 03:00 UTC).

## Beyond the minimum

The extras from the brief (Phase 7; details and measurements in [docs/phase-7-report.md](docs/phase-7-report.md)):

- **7a Roles and private pages:**
  - roles are stored in the database;
  - every admin page and action is checked on the server (a USER gets a real 404, and the admin API answers 403);
  - cart, checkout, orders, account and subscribe need a login;
  - another user's order id is a 404.
- **7b Use my location:** fills city, state and pincode on the address form.
  - Lookups go through our own route to OpenStreetMap Nominatim, with a proper User-Agent, a site-wide 1 request/s limit, a 24 h cache and attribution.
  - Denied permission, a missing postcode or a failed lookup each give a message, and nothing typed is overwritten.
- **7c Reviews and ratings:**
  - buyers rate products 1–5 and write a review;
  - product pages show the average and the count;
  - at 3+ reviews, an AI "Customers say" summary (2–3 sentences, 3–4 tags) labelled "AI-generated from customer reviews". It is made after the response, so saving never waits, and it is validated with Zod.
  - Reviews reach the model as delimited untrusted data.
- **7d AI taste match:** 3 questions → 2 real, active, in-stock products, each with a brewing tip.
  - Replies are validated and retried once.
  - Otherwise a labelled rule-based match is shown.
- **7e Monthly subscriptions:**
  - subscribe to a pack (and grind) with an address and the test card; the first order is placed at once;
  - `/account` lists active subscriptions with Cancel;
  - a daily Vercel Cron places one `PAID` order per month (`sub:<id>:<YYYY-MM>`, idempotent) and skips out-of-stock months without touching stock.
- **Brewing guide:** water, temperature and time on every product page (built in Phase 3).

**Try them on the live site** (https://brewbazaar.vercel.app). Sign up first: pay with the test card `4242 4242 4242 4242`, any future expiry and any 3-digit code (`4000 0000 0000 0002` is always declined).

| Extra              | How to try it                                                                                                                                                                                               |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7a Roles           | Logged out, open `/orders` or `/account`: you land on the login page. Logged in as a normal user, open `/admin`: "Page not found".                                                                          |
| 7b Use my location | Add something to the cart, go to `/checkout`, press **Use my location** and allow it: city, state and pincode fill in.                                                                                      |
| 7c Reviews         | Buy a product, then open its page: the review form appears (others see "Only customers who bought this can review."). The AI summary needs an API key, which isn't set on the live site, so it isn't shown. |
| 7d Taste match     | `/taste-match` (also in the header): answer 3 questions, get 2 products with tips. Without an API key the live site uses the labelled rule-based matcher.                                                   |
| 7e Subscriptions   | On any product page press **Subscribe monthly**, choose a pack (and grind), address and test card: the first order is placed, and `/account` lists the subscription with Cancel.                            |
| Brewing guide      | Any product page, under "Brewing guide".                                                                                                                                                                    |
| 9.1 Wrong-price guard | Every order path re-prices from the DB; a pack below its minimum or ₹50, or >70% total discount, is blocked ("This item can't be bought right now…") and logged at `/admin/price-alerts`. Admin price edits over 50% need **Confirm**. |
| 9.2 Product video  | Admin pastes a YouTube link on the product form; the page shows "Watch how it's brewed" below the brewing guide and loads YouTube only after **Play**. No seed product has a video yet. |
| 9.3 Order tracking | `/admin/orders/<id>`: **Move to …** one step at a time and courier details. Customers see a dated timeline on their order and can **Cancel order** while it is Placed (stock goes back). |
| 10.1 Expiry batches | Add batches on the admin product form; orders sell the soonest-expiring batch and never an expired one. Packs ≤ 60/30 days from expiry show "Best before soon" at 10%/25% off; `/admin/expiry` lists 90-day risk. |
| 10.2 AI price check | Saving a price asks the AI for a second opinion and the daily cron scans the catalogue. No `ANTHROPIC_API_KEY` is set on the live site, so it shows "AI check unavailable; rules check only" and never blocks on AI. |
| Coupons            | `/offers` (in the header) lists codes WELCOME10, SAVE100 (₹100 off ≥ ₹999), TEA15 (15% off ≥ ₹499); apply one in the cart. Admins manage them at `/admin/coupons`. |
| Chatbot            | **Help & chat** (bottom right): suggests real products, answers product questions from our data, and opens support tickets (`/account/tickets`, `/admin/tickets`). Runs in rule-based "Quick help mode" until `ANTHROPIC_API_KEY` is set. |

Other things built beyond the minimum:

- **Rate limits:**
  - sign-up 10 per IP per hour;
  - failed logins per email and per IP;
  - location lookups;
  - taste match;
  - all stored in the database, so they hold across serverless instances.
- **Real 404s:** unknown products, other users' orders and admin pages for non-admins return a 404 status, not a soft "not found".
- **Database sessions:** hand-rolled. The cookie holds a random token and the database stores only its HMAC. Logging out deletes the session everywhere. Passwords use bcrypt (cost 10).
- **Accessibility:**
  - axe scans of 12 key pages at 2 widths;
  - a keyboard-only purchase test;
  - 44 px tap targets;
  - labelled fields with linked errors;
  - forms that can't submit before they work (hydration guards);
  - Lighthouse accessibility 100.
- **Data integrity in the database:** CHECK constraints for prices, stock ≥ 0, pack sizes, ratings, review lengths and subscription quantities; one-transaction checkout with a conditional stock update; and idempotency keys.

## Status of the gates

Every phase gate and its evidence is in [docs/](docs/) (`phase-1-report.md` to `phase-8-report.md`). Three points to know:

- **AI gates: pending.** No `ANTHROPIC_API_KEY` is set, so the real-model checks (10 review summaries incl. a prompt injection; taste-match p95 and invalid picks) are marked PENDING. The AI code is complete and tested with a stub; with a key, run `npm run ai:gates -- summaries` and `npm run ai:gates -- taste`.
- **Admin:** there is no public demo admin account. The admin features are proven by `tests/e2e/admin.spec.ts` and `tests/e2e/done-when.spec.ts` (an admin adds, edits and hides products and sees orders), run against the live site.
- **Lighthouse:** accessibility 100 on every key page. Performance is a **FAIL as measured** (79–93 per page on a slow, busy laptop). An A/B with the Phase 6 build on the same machine shows no regression (see [docs/phase-7-report.md](docs/phase-7-report.md)).

## How this was built

- **PLAN.md came first:** written before any code (commit `9cc4869`, with CLAUDE.md), then aligned with the full brief in `51b3ea0`. It lists the phases, gates and decisions. Every step was built from it.
- **CLAUDE.md** holds the working rules for Claude Code: money in paise, Zod at every boundary, migrations only through `migrate dev`, tests only against the test database, and never printing secrets.
- **[logs/](logs/)** has the full Claude Code sessions, converted to markdown, with secrets redacted.
- **[docs/](docs/)** has a report per phase with what was built, the measured gates and the issues found.

## Test list

Every row is from a real run on 2026-12-18. **Live** means the Playwright suite against https://brewbazaar.vercel.app; **test DB** means the integration tests on `brewbazaar_test`. Rows 1–4 are the brief's 4 "Done when" checks (`tests/e2e/done-when.spec.ts`). Items marked _wrong use_ check that misuse is refused.

| #   | Check                                                                                                                            | Checked on                 | Result |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------ |
| 1   | Done when: coffee cannot be added to the cart without picking a grind; the server also answers 400 (_wrong use_)                 | Live, 2026-12-18           | Pass   |
| 2   | Done when: changing the pack size (100 g ↔ 250 g) changes the price                                                              | Live, 2026-12-18           | Pass   |
| 3   | Done when: a user places an order and the stock for that pack drops (admin view before and after)                                | Live, 2026-12-18           | Pass   |
| 4   | Done when: the admin adds a new product and it appears on the store                                                              | Live, 2026-12-18           | Pass   |
| 5   | Checkout with an empty cart is blocked (_wrong use_)                                                                             | Live, 2026-12-18           | Pass   |
| 6   | A declined test card shows a decline message; nothing is charged and the cart stays as it was (_wrong use_)                      | Live, 2026-12-18           | Pass   |
| 7   | Another user's order URL shows a 404, and so does a made-up order id (_wrong use_)                                               | Live, 2026-12-18           | Pass   |
| 8   | A normal user typing any `/admin` address gets a 404, and every admin action or API answers 403 (_wrong use_)                    | Live, 2026-12-18           | Pass   |
| 9   | Someone who hasn't bought a product can't review it: no form on the page, and the API answers 403 `not_buyer` (_wrong use_)      | Live + test DB, 2026-12-18 | Pass   |
| 10  | The subscription cron without the secret answers 401 (_wrong use_); with it, two runs in the same month create exactly one order | Live + test DB, 2026-12-18 | Pass   |
| 11  | A pack priced at ₹1 (set straight in the DB) can't be bought: no order, stock unchanged, a price alert is logged (_wrong use_) | Test DB (integration + E2E), 2026-12-18 | Pass |
| 12  | Cancelling a Placed order restores that pack's stock (and batches) exactly once; cancelling after Packed is refused | Test DB, 2026-12-18 | Pass |
| 13  | An unknown coupon code is rejected ("This code isn't valid"), and so is one under its minimum (_wrong use_) | Test DB, 2026-12-18 | Pass |
| 14  | The chatbot suggests only real, active products (name, price, link) and refuses a prompt-injection message (_wrong use_) | Test DB (integration + E2E), 2026-12-18 | Pass |
