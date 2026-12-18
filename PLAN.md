# BrewBazaar: Project Plan

> "Loose tea & coffee, chosen by taste"

This file says **what** we're building and in what order. `CLAUDE.md` says **how** to work on it. The full project brief is in `docs/BRIEF.md`.

> **Plan history.** The first version of this plan was committed before any code (`9cc4869`). It was then aligned with the full brief (`51b3ea0`) before any feature work. Later changes are recorded in the commit log. Phases 9 and 10 ("Post-submission extras") were added after the v1.0.0 submission (tag `v1.0.0`, `dd7c3fa`).

## 1. Product

BrewBazaar is an online shop for loose-leaf tea and coffee that sells in India (prices in INR). Shoppers browse about 30 teas and coffees, choose by taste notes, origin and roast, pick a size (and a grind for coffee), add items to a cart and check out. Admins manage the catalogue, stock and orders.

### Users

| Who               | Can do                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| Guest             | Browse the catalogue and view products                                                                           |
| Customer (`USER`) | Everything a guest can, plus cart, checkout, order history, account page and (Phase 7) subscriptions and reviews |
| Admin (`ADMIN`)   | Everything a customer can, plus create, edit and hide products, manage stock, view all orders                    |

### Not in scope (for now)

- A real payment gateway (checkout uses a synchronous mock card check; see Decisions)
- Multiple currencies, international shipping
- Pack sizes other than 100 g and 250 g
- Wishlists, coupons

## 2. Required features

Everything below comes from `docs/BRIEF.md`; brief wording is quoted as written. Each item names the phase that builds it and the tests that prove it.

### 8 core features

| #   | Core feature (brief)                         | Phase                  | Tests                                                                                                                           |
| --- | -------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Sign up and log in                           | 2                      | E2E: sign up, log out, log back in. Integration: a duplicate email and a wrong password are rejected                            |
| 2   | Product list that comes from your database   | 1 (step 1.5)           | Integration: `getProducts()` returns 30 products from the test DB. E2E: `/products` shows ≥ 25 product cards                    |
| 3   | Search or filter                             | 3                      | Integration: each filter and combinations. E2E: search and filters update the URL and the results                               |
| 4   | Product page                                 | 3 (placeholder in 1.5) | E2E: the product page shows type, origin, taste notes, roast (coffee), size selector, grind selector (coffee) and brewing guide |
| 5   | Cart, saved in the database for each user    | 4                      | Integration: cart lines are stored per user. E2E: the cart survives logging out and back in                                     |
| 6   | Checkout with a fake payment (no real money) | 4                      | E2E: `4242 4242 4242 4242` succeeds; `4000 0000 0000 0002` is declined. Integration: checkout with an empty cart is blocked     |
| 7   | Order history for the user                   | 4                      | E2E: a new order appears in history. Integration: another user's order returns 404                                              |
| 8   | Admin page to add and edit products          | 5                      | E2E: the admin adds a product and it appears on the store; the admin edits a price and the store shows the new price            |

### Also required for BrewBazaar (4)

| #   | Requirement (brief)                                                                                  | Phase                          | Tests                                                                                                                                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Every product shows type, origin and taste notes                                                     | 1 (cards), 3 (product page)    | E2E (1.5): each card shows origin, ≥ 2 taste notes and a Tea/Coffee badge. E2E (3): the product page shows type, origin and taste notes                                                                 |
| 2   | Coffee has a roast level and a grind (whole bean, filter, espresso) picked before adding to the cart | 1 (schema), 3 (UI), 4 (server) | DB CHECK test (1.2); Zod negative cases (1.4); E2E (3): a coffee page shows its roast level and Add to cart stays disabled until a grind is picked; Integration (4): coffee without a grind returns 400 |
| 3   | Pack sizes 100 g and 250 g, each with its own price and stock                                        | 1 (schema, seed), 3, 4         | Unit (1.4): exactly 100 g and 250 g, price rules; E2E (3): changing the size changes the price; Integration (4): checkout lowers the stock of the chosen pack only                                      |
| 4   | Filter by tea or coffee, origin and taste                                                            | 3                              | Integration: `type`, `origin` and `taste` filters. E2E: each filter narrows the results                                                                                                                 |

### Data to start with

| Requirement (brief)                                                                             | Phase        | Tests                                                                             |
| ----------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------- |
| At least 25 products, both tea and coffee                                                       | 1 (step 1.3) | Unit (1.4): ≥ 25 products, both types present, unique slugs                       |
| Each product has: name, type, origin, taste notes, roast (coffee), pack sizes and prices, image | 1 (step 1.3) | Unit (1.4): every seed product passes the Zod schema, and every image file exists |

### 4 "Done when" checks

These are also the E2E test names in Phase 6, word for word.

| #   | Done when (brief)                                        | Phase              | Built and tested in                              |
| --- | -------------------------------------------------------- | ------------------ | ------------------------------------------------ |
| 1   | Coffee cannot be added without picking a grind           | 3 (UI), 4 (server) | E2E (3) and Integration (4); full E2E in Phase 6 |
| 2   | Changing pack size changes the price                     | 3                  | E2E (3); full E2E in Phase 6                     |
| 3   | A user places an order and the stock for that pack drops | 4                  | Integration (4); full E2E in Phase 6             |
| 4   | The admin adds a new product and it appears on the store | 5                  | E2E (5); full E2E in Phase 6                     |

### 6 extra ideas

| Idea (brief)                    | Done when (brief)                                                                                                                                                                                                                                                                                                                                                                | Phase                                         | Tests                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------- |
| Roles and private pages         | Every user has a role, user or admin, saved in the database. Only an admin can open the admin pages or do admin actions, even by typing the admin page address directly. Cart, checkout and order history need a login; a logged-out visitor is sent to the login page. A user cannot see another user's order, even by changing the order id in the URL                         | 2 (built), 4 (order ownership), 7a (verified) | See step 7a                                                                  |
| Use my location                 | A "Use my location" button fills the city and pincode in the address form from the browser's location                                                                                                                                                                                                                                                                            | 7b                                            | See step 7b                                                                  |
| AI taste match                  | The user answers 3 questions: strong or light, with milk or black, favourite flavour. AI suggests 2 BrewBazaar products with a brewing tip for each                                                                                                                                                                                                                              | 7d                                            | See step 7d                                                                  |
| Brewing guide                   | Each product page shows water amount, temperature and steeping time                                                                                                                                                                                                                                                                                                              | 3 (the fields are already in the schema)      | E2E (3): each product page shows water amount, temperature and steeping time |
| Subscription                    | The user can repeat a product every month. The account page lists active subscriptions                                                                                                                                                                                                                                                                                           | 7e                                            | See step 7e                                                                  |
| Reviews, ratings and AI summary | Logged-in buyers can rate a product 1 to 5 and write a review. The page shows the average rating and the review count. When a product has 3 or more reviews, AI writes a "Customers say" summary: 2 to 3 sentences plus 3 to 4 short tags such as "Aroma: strong" or "Taste: bitter". It is labelled "AI-generated from customer reviews" and updates when a new review is added | 7c                                            | See step 7c                                                                  |

### Submission

| Item (brief)                                                         | Phase                     | How it's checked                                                                                            |
| -------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Live URL: public, no passcode, opens in a private (incognito) window | 1 (step 1.7), 8           | Phase 1 and 8 gates: open it in incognito; Vercel Deployment Protection doesn't cover the production domain |
| GitHub URL: public repo, built from an empty folder                  | Step 0, 8                 | Repo is public; history starts with the first `docs:` commit                                                |
| CLAUDE.md                                                            | Step 0, 8                 | Reviewed at submission                                                                                      |
| PLAN.md: the steps, in order, written before prompting               | Step 0, 8                 | First commit; later changes are separate `docs:` commits                                                    |
| logs/                                                                | Every phase, 8            | Exported after each session; checked for keys and passwords before each push                                |
| README.md                                                            | 1 (step 1.7, skeleton), 8 | Phase 8 gate: live URL, stack, database, extras, and 8–10 Pass/Fail tests including wrong use               |

**Coverage:** every item in the brief maps to a phase and a test above. Three items are process checks done by hand in the Phase 8 gate, not automated tests: the repo built from an empty folder, PLAN.md written before prompting, and CLAUDE.md.

## 3. Tech stack

| Layer                      | Choice                                                                                                            |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Framework                  | Next.js 16 (App Router, Server Components, `cacheComponents` on), TypeScript strict                               |
| Styling                    | Tailwind CSS 4 with theme colours: cream background, deep brown text, green accent (tea), amber accent (coffee)   |
| Database                   | PostgreSQL 18 on Neon, region `aws-ap-southeast-1` (Singapore): `brewbazaar` (prod) and `brewbazaar_test` (tests) |
| ORM                        | Prisma 6, with committed migrations; CHECK constraints in hand-written SQL migrations                             |
| Validation                 | Zod, shared by server code and forms                                                                              |
| Auth (Phase 2)             | Email + password, bcryptjs (cost 10), roles `USER` / `ADMIN`                                                      |
| Unit and integration tests | Vitest + @vitest/coverage-v8                                                                                      |
| E2E tests                  | Playwright (Chromium)                                                                                             |
| Benchmarks                 | autocannon (latency), Lighthouse CI, seed-idempotency script                                                      |
| Hosting                    | Vercel (functions in `sin1`, Singapore) + Neon (database)                                                         |
| CI                         | GitHub Actions: lint, typecheck, unit tests, build                                                                |

## 4. Architecture

```
src/
  app/              routes (Server Components by default); route handlers in app/api
  components/       UI components (ProductCard, badges, chips, ...)
  lib/              pure code with no DB access: money.ts, taste-notes.ts, validation/, db.ts
  server/           data access and business rules (products.ts; later cart.ts, orders.ts, ...)
prisma/
  schema.prisma, migrations/, seed.ts, seed-data/products.ts
scripts/            SVG generator, benchmark scripts
tests/
  integration/      Vitest against DATABASE_URL_TEST
  e2e/              Playwright
public/products/    generated product SVGs (<slug>.svg)
docs/               BRIEF.md (project brief), phase reports (phase-N-report.md)
logs/               exported Claude Code session logs
```

- Pages and route handlers get data through functions in `src/server/*`. Components never import Prisma.
- Mutations (from Phase 2 on) go through Server Actions or route handlers that validate input with Zod and then call `src/server/*`.
- When a rule fits in one table, a DB CHECK constraint enforces it. Rules that span tables (grind vs product type, stock decrement, order totals) live in `src/server` and have tests.

## 5. Data model (core)

Conventions:

- Models and fields are camelCase in TypeScript, and tables and columns are snake_case in the DB (`@map` / `@@map`). Table names are singular: `user`, `product`, `product_variant`, `cart`, `cart_item`, `order`, `order_item`.
- Every `id` is a `String` with `@default(cuid())`.
- Money is always `Int` paise, in fields named `...Paise`.
- `createdAt` defaults to `now()`, and `updatedAt` uses `@updatedAt`.

Tables for the Phase 7 extras (reviews, subscriptions) are added by their own migrations in that phase.

### Enums

| Enum          | Values                                   |
| ------------- | ---------------------------------------- |
| `Role`        | `USER`, `ADMIN`                          |
| `ProductType` | `TEA`, `COFFEE`                          |
| `RoastLevel`  | `LIGHT`, `MEDIUM`, `MEDIUM_DARK`, `DARK` |
| `Grind`       | `WHOLE_BEAN`, `FILTER`, `ESPRESSO`       |
| `OrderStatus` | `PAID`, `FAILED`, `CANCELLED`            |

### User

| Field                | Type     | Notes                      |
| -------------------- | -------- | -------------------------- |
| id                   | String   | cuid                       |
| email                | String   | unique; stored lower-cased |
| passwordHash         | String   | bcryptjs, cost 10          |
| name                 | String?  |                            |
| role                 | Role     | default `USER`             |
| createdAt, updatedAt | DateTime |                            |

Relations: `cart` (0..1), `orders` (0..n).

### Product

| Field                | Type        | Notes                                                         |
| -------------------- | ----------- | ------------------------------------------------------------- |
| id                   | String      | cuid                                                          |
| slug                 | String      | unique, kebab-case, stable once published                     |
| name                 | String      |                                                               |
| type                 | ProductType |                                                               |
| origin               | String      | country, plus region where sensible, e.g. "India, Darjeeling" |
| description          | String      | 1–2 sentences                                                 |
| tasteNotes           | String[]    | 2–6 entries from the controlled vocabulary                    |
| roastLevel           | RoastLevel? | required for COFFEE, null for TEA (DB CHECK)                  |
| imageUrl             | String      | e.g. `/products/<slug>.svg`                                   |
| brewWaterMl          | Int         | water per serving                                             |
| brewTempC            | Int         |                                                               |
| brewTimeSec          | Int         |                                                               |
| isActive             | Boolean     | default `true`; inactive products are hidden from the shop    |
| createdAt, updatedAt | DateTime    |                                                               |

Indexes: `type`, `origin`, `isActive`. Relations: `variants` (1..n).

### ProductVariant

| Field      | Type   | Notes                              |
| ---------- | ------ | ---------------------------------- |
| id         | String | cuid                               |
| productId  | String | FK to Product, `onDelete: Cascade` |
| sizeGrams  | Int    | 100 or 250 (DB CHECK)              |
| pricePaise | Int    | > 0 (DB CHECK)                     |
| stock      | Int    | >= 0 (DB CHECK)                    |

Unique: `(productId, sizeGrams)`.

### Cart

| Field                | Type     | Notes                                                       |
| -------------------- | -------- | ----------------------------------------------------------- |
| id                   | String   | cuid                                                        |
| userId               | String   | unique (one cart per user), FK to User, `onDelete: Cascade` |
| createdAt, updatedAt | DateTime |                                                             |

### CartItem

| Field     | Type   | Notes                                             |
| --------- | ------ | ------------------------------------------------- |
| id        | String | cuid                                              |
| cartId    | String | FK to Cart, `onDelete: Cascade`                   |
| variantId | String | FK to ProductVariant, `onDelete: Cascade`         |
| grind     | Grind? | required for coffee, null for tea (service layer) |
| quantity  | Int    | > 0 (DB CHECK)                                    |

Unique: `(cartId, variantId, grind)`. See Decisions, item 2, about NULL grind.

### Order

| Field                                        | Type        | Notes                                                  |
| -------------------------------------------- | ----------- | ------------------------------------------------------ |
| id                                           | String      | cuid                                                   |
| userId                                       | String      | FK to User (orders are kept: `onDelete: Restrict`)     |
| status                                       | OrderStatus | set explicitly at checkout                             |
| totalPaise                                   | Int         | computed on the server from DB prices                  |
| fullName, phone, line1, city, state, pincode | String      | shipping address                                       |
| line2                                        | String?     |                                                        |
| paymentRef                                   | String?     | reference from the mock payment step                   |
| idempotencyKey                               | String      | unique; a repeated checkout returns the existing order |
| createdAt                                    | DateTime    |                                                        |

Index: `userId`.

### OrderItem

| Field          | Type    | Notes                                     |
| -------------- | ------- | ----------------------------------------- |
| id             | String  | cuid                                      |
| orderId        | String  | FK to Order, `onDelete: Cascade`          |
| variantId      | String? | FK to ProductVariant, `onDelete: SetNull` |
| productName    | String  | snapshot                                  |
| sizeGrams      | Int     | snapshot                                  |
| grind          | Grind?  | snapshot                                  |
| unitPricePaise | Int     | snapshot                                  |
| quantity       | Int     | > 0 (DB CHECK)                            |

The snapshot fields mean order history still renders after a product is edited or deleted.

### Session (Phase 2)

| Field     | Type     | Notes                                                                                    |
| --------- | -------- | ---------------------------------------------------------------------------------------- |
| id        | String   | `HMAC-SHA256(AUTH_SECRET, token)` in hex; the raw token exists only in the user's cookie |
| userId    | String   | FK to User, `onDelete: Cascade`                                                          |
| expiresAt | DateTime | 7 days after login; expired rows are rejected and deleted on use                         |
| createdAt | DateTime |                                                                                          |

Indexes: `userId`, `expiresAt`. Logout deletes the row, so a copied cookie stops working at once.

### RateLimit (Phase 2)

| Field   | Type     | Notes                                                                           |
| ------- | -------- | ------------------------------------------------------------------------------- |
| key     | String   | primary key: `<action>:<scope>:<HMAC of the IP or email>`; no raw IPs or emails |
| count   | Int      | attempts in the current window, ≥ 1 (DB CHECK)                                  |
| resetAt | DateTime | end of the current fixed window                                                 |

Index: `resetAt`. Counters are updated with one atomic `INSERT … ON CONFLICT` statement, so every serverless instance shares them.

### Database CHECK constraints (separate SQL migration after `init`)

| Table           | Constraint                                                                                |
| --------------- | ----------------------------------------------------------------------------------------- |
| product         | `(type = 'TEA' AND roast_level IS NULL) OR (type = 'COFFEE' AND roast_level IS NOT NULL)` |
| product_variant | `stock >= 0`, `price_paise > 0`, `size_grams IN (100, 250)`                               |
| cart_item       | `quantity > 0`                                                                            |
| order_item      | `quantity > 0`                                                                            |

### Rules enforced in `src/server` (they span tables)

- A cart or order line for a COFFEE product must have a grind, and a TEA line must have no grind.
- Cart quantity can't exceed available stock. This is checked when adding to the cart and again at checkout.
- `Order.totalPaise` is the sum of `unitPricePaise × quantity` using current DB prices.
- Checkout decrements stock in one transaction with a conditional update (`stock >= quantity`), so two checkouts at once can't oversell. The DB CHECK is the backstop.
- Inactive products can't be added to a cart.

### Catalogue reference data

- **Taste-note vocabulary** (`src/lib/taste-notes.ts`): floral, fruity, citrus, malty, nutty, chocolatey, caramel, spicy, earthy, smoky, grassy, honey, berry, woody, minty.
- **Brew guide ranges**: water 50–1000 ml, temperature 60–100 °C, time 30–600 s. Typical values: green tea 80 °C / 120 s; black tea 95 °C / 240 s; herbal 100 °C / 300 s; filter coffee 93 °C / 240 s; 200–250 ml per serving.
- **Pricing**: the 100 g price is ₹199–₹899 in the seed data. The 250 g price must be more than the 100 g price and less than 2.5× it.

## 6. Phases

Each phase has a test suite and ends with a gate that includes at least one benchmark. The next phase starts only after every box is ticked, and earlier gates must stay green. Session logs are exported to `logs/NN-phaseN-<topic>.md` after each session.

### Phase 1: Foundation, data model, seed, read-only catalogue, deploy

**Goal:** a deployed public site where `/products` lists 30 teas and coffees from Postgres, with the full core schema in place and CI running.

| Step | Scope                                                                                                                                     |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1  | Scaffold Next.js and tooling (Prettier, Vitest, Playwright, Zod, Prisma, tsx), CI workflow, landing page, `formatPrice` + tests           |
| 1.2  | Prisma schema (full core model), `init` migration, CHECK-constraints migration, `src/lib/db.ts`; apply to prod and test DBs               |
| 1.3  | Seed data: 15 teas + 15 coffees in `prisma/seed-data/products.ts`, idempotent `prisma/seed.ts`, admin user from env, generated SVG images |
| 1.4  | Zod product schema, unit tests (including negative cases), integration test for `getProducts()` against the test DB                       |
| 1.5  | `/products` grid, placeholder `/products/[slug]`, `loading.tsx`, empty state, `/api/health`, Playwright E2E                               |
| 1.6  | Benchmarks (latency, Lighthouse, seed idempotency) and `docs/phase-1-report.md` with real numbers                                         |
| 1.7  | Vercel + Neon deployment (`vercel-build`, `DIRECT_URL`), README skeleton, production verification                                         |

**Implementation notes**

- **1.2:** the cart unique index `(cart_id, variant_id, grind)` uses `NULLS NOT DISTINCT` (Postgres 18), set in the SQL constraints migration, so two tea lines for the same variant can't exist. Afterwards, prove there's no schema drift: `prisma migrate dev --create-only` must produce an empty migration (delete it after). If `migrate dev` can't create a shadow database on Neon, stop and ask.
- **1.4:** `npm test` runs unit tests only (`src/**`). `npm run test:integration` runs `tests/integration/**` with `DATABASE_URL_TEST`. CI runs unit tests only.
- **1.5:** with `cacheComponents` on, cache with `"use cache"` + `cacheLife`, not `export const revalidate`. Wrap uncached DB reads in `<Suspense>`, and tag cached reads so admin saves in Phase 5 can call `revalidateTag` / `updateTag`. Check the bundled Next.js docs (`node_modules/next/dist/docs/`) first. Product images are SVGs, so `next/image` needs `unoptimized` for them; don't enable `dangerouslyAllowSVG`.
- **1.7:** set the Vercel function region to `sin1` to match Neon (`aws-ap-southeast-1`). The brief requires a live URL that's public with no passcode, so use the production domain and check that Vercel Deployment Protection doesn't cover it.

**Exit gate**

- [x] `lint`, `typecheck`, `build`: 0 errors; CI is green on GitHub
- [x] Unit tests pass, including the negative validation cases
- [x] Integration tests pass against the test DB
- [x] E2E passes locally and against the live URL
- [x] Seed is idempotent, < 15 s per run
- [x] Production `/products` p95 < 600 ms
- [x] Lighthouse `/products`: Performance ≥ 85, Accessibility ≥ 90
- [x] Live URL opens in an incognito window with 30 products showing
- [x] `docs/phase-1-report.md` committed with real numbers
- [x] Session logs exported to `logs/`, checked for secrets, committed
- [x] `.env` is not in git (`git ls-files | grep .env` shows only `.env.example`)

### Phase 2: Auth and roles

**Goal:** people can sign up, log in and log out; roles live in the DB, and every guard runs on the server.

**Scope**

- Sign-up, log-in and log-out with email and password (bcryptjs, cost 10). The role is stored on `User`: `USER` by default, `ADMIN` from the seed.
- Server-side guards: logged-out users are redirected to the login page from `/cart`, `/checkout`, `/orders` and `/account` (the account page is needed for subscriptions in 7e); non-admins are blocked from `/admin` pages and from admin APIs.

**Tests**

- Unit: sign-up and log-in schemas (bad email, short password, missing fields).
- Integration: sign-up creates a `USER`; a duplicate email is rejected; a wrong password is rejected; a `USER` session calling an admin API is rejected.
- E2E: sign up, log out, log back in; logged-out visits to `/cart`, `/checkout`, `/orders` and `/account` redirect to the login page; a `USER` can't open `/admin`.

**Gate**

- [x] Login p95 < 500 ms (`bench:latency` against the login endpoint)
- [x] `passwordHash` never appears in a response: a test checks auth and account responses for the field name and for bcrypt hashes
- [x] All tests above pass; CI green

### Phase 3: Catalogue search, filters and product page

**Goal:** shoppers find products by search and filters, and the product page lets them choose exactly what to buy.

**Scope**

- Search (`q`) and filters (`type`, `origin`, `taste`, `roast`) live in the URL query string, so results can be shared and survive a reload.
- The origin filter works by country = text before the first comma. 'India & Brazil' (House Espresso Blend) matches both India and Brazil.
- Product page `/products/[slug]`: type, origin, taste notes and roast level (coffee); pack-size selector (100 g / 250 g) that changes the price; grind selector for coffee, with Add to cart disabled until a grind is picked.
- Brewing guide on every product page: water amount, temperature and steeping time. This is the brief's "Brewing guide" extra idea, built here because the fields are already in the schema.

**Tests**

- Unit: parsing of search params with Zod, including invalid values.
- Integration: each filter, and combinations of filters, return the right products from the test DB.
- E2E: searching and filtering update the URL and the results; a reload keeps them; the product page shows type, origin and taste notes, and a coffee page shows its roast level; changing the size changes the price; coffee's Add to cart stays disabled until a grind is picked; tea has no grind selector; each product page shows water amount, temperature and steeping time.

**Gate**

- [x] Filter p95 < 300 ms with 1,000 synthetic products (generated into the test DB; measured against a local production build)
- [x] All tests above pass; CI green

### Phase 4: Cart, checkout and orders

**Goal:** a logged-in shopper can buy, stock stays correct under load, and order history is private.

**Scope**

- Cart stored in the DB, one per user.
- The server rejects a coffee line without a grind with 400 (and a tea line with a grind).
- Checkout with an address and a fake card: `4242 4242 4242 4242` succeeds (order `PAID`); `4000 0000 0000 0002` is declined (order `FAILED`, stock unchanged).
- Stock is decremented atomically in the same transaction as the order. An idempotency key makes a double submit create only one order.
- Order history with an ownership check: opening another user's order returns 404.

**Tests**

- Unit: card-number check; cart-line rules.
- Integration: coffee without a grind returns 400; checkout with an empty cart is blocked; a successful checkout lowers the stock of the chosen pack only and empties the cart; a declined card leaves stock and cart unchanged; the same idempotency key twice creates one order; another user's order returns 404.
- E2E: the cart survives logging out and back in; add to cart, check out with 4242…, and see the order in history; checking out with 4000…0002 shows a decline message.

**Gate**

- [x] 20 parallel checkouts against a variant with stock 5 produce exactly 5 `PAID` orders; stock ends at 0 and is never negative
- [x] All tests above pass; CI green

### Phase 5: Admin

**Goal:** admins manage the catalogue and see orders, and changes reach the store quickly.

**Scope**

- Create and edit products (teas and coffees), with the form validated by `src/lib/validation/product.ts`.
- Products list showing stock per pack, so stock changes can be seen (also used by the Phase 6 stock check).
- Hide and unhide products (`isActive`).
- List all orders.
- Saving revalidates the store's cached pages (`revalidateTag` / `updateTag`; see the step 1.5 note).

**Tests**

- Unit: admin form validation (reuses the product schema's negative cases).
- Integration: create, edit and hide through the admin service; non-admin calls are rejected.
- E2E: an admin creates a product and it shows on `/products`; editing a price shows the new price on the store; hiding a product removes it; the orders list shows orders.

**Gate**

- [x] A new product is visible on the store within 5 s of saving (measured against the live URL)
- [x] All tests above pass; CI green

### Phase 6: Hardening

**Goal:** everything required works on the live site, end to end.

**Scope**

- A full E2E suite run against the live URL, covering:
  - The 4 "Done when" checks, with these test names (word for word from the brief):
    - `Coffee cannot be added without picking a grind`
    - `Changing pack size changes the price`
    - `A user places an order and the stock for that pack drops`
    - `The admin adds a new product and it appears on the store`
  - The 8 core features: sign up and log in; product list from the database; search or filter; product page; cart saved per user; checkout with fake payment; order history; admin add and edit.
- Tests that place orders on the live site use a dedicated test account and a test product created by the admin test, so they don't drain real stock. The test product is hidden afterwards.
- Lighthouse on key pages: `/`, `/products`, a tea product page and a coffee product page.
- Fix whatever fails; re-run every earlier benchmark.

**Gate**

- [x] Full E2E suite green against the live URL
- [x] Lighthouse Performance ≥ 85 and Accessibility ≥ 90 on every key page
- [x] Every earlier phase gate re-checked against the live URL

### Phase 7: Extras

**Goal:** the extra ideas from the brief, each built and tested as its own step. Five of the six ideas are built here. The sixth, **Brewing guide**, is built in Phase 3 because its fields are already in the schema, and its test is in the Phase 3 E2E suite.

New tables (for example reviews and subscriptions) come as new migrations. AI features (7c, 7d) use the Anthropic API from the server only: the model name comes from `AI_MODEL` and the key from `ANTHROPIC_API_KEY`, and neither ever reaches client code or logs. Tests replace the model with a stub. See Decisions, items 6 and 7.

#### 7a: Roles and private pages (verification)

**Done when (brief):** Every user has a role, user or admin, saved in the database. Only an admin can open the admin pages or do admin actions, even by typing the admin page address directly. Cart, checkout and order history need a login; a logged-out visitor is sent to the login page. A user cannot see another user's order, even by changing the order id in the URL

**Scope:** built in Phases 2 and 4; this step adds a dedicated test suite that proves every clause.

**Tests**

- Integration: every user row has a role, and sign-up stores `USER`; each admin action called with a `USER` session is rejected.
- E2E: a `USER` typing an admin page address directly is blocked; logged-out visits to the cart, checkout and order history are sent to the login page; changing the order id in the URL to another user's order shows 404.

#### 7b: Use my location

**Done when (brief):** A "Use my location" button fills the city and pincode in the address form from the browser's location

**Scope:** a "Use my location" button on the checkout address form. It reads the browser's geolocation and sends the coordinates to our own server route. That route calls OpenStreetMap Nominatim reverse geocoding (free, no key) with a proper User-Agent identifying BrewBazaar, stays within Nominatim's usage policy (at most 1 request per second, "© OpenStreetMap contributors" attribution), and returns the city and pincode. The button fills both fields, which stay editable. Manual entry always works:

- If permission is denied, the form shows a message and keeps what the user typed.
- If Nominatim has no postcode, only the city is filled and the user is asked to type the pincode.
- If the lookup fails, the form shows a message and nothing is overwritten.

**Tests**

- Unit: mapping a Nominatim response to city and a 6-digit pincode, including a response with no postcode.
- Integration (Nominatim mocked): the server route sends the User-Agent header and handles a missing postcode and an upstream error.
- E2E (Playwright with mocked geolocation and a stubbed route response): clicking the button fills city and pincode; denying permission shows a message and leaves the fields unchanged; with no postcode, the city is filled and the pincode stays editable and empty; typing an address by hand always works.

#### 7c: Reviews, ratings and AI summary

**Done when (brief):** Logged-in buyers can rate a product 1 to 5 and write a review. The page shows the average rating and the review count. When a product has 3 or more reviews, AI writes a "Customers say" summary: 2 to 3 sentences plus 3 to 4 short tags such as "Aroma: strong" or "Taste: bitter". It is labelled "AI-generated from customer reviews" and updates when a new review is added

**Scope:** logged-in buyers rate a product 1–5 and write a review (one review per user per product). The product page shows the average rating and review count. At 3 or more reviews, the server generates a "Customers say" summary (2–3 sentences plus 3–4 short tags), stores it, shows it labelled "AI-generated from customer reviews", and regenerates it when a new review is added.

**Tests**

- Unit: ratings 0 and 6 are rejected; the summary output is validated (2–3 sentences, 3–4 tags).
- Integration (stubbed AI): a logged-out user or a non-buyer can't review; average and count are correct; no summary at 2 reviews; a summary appears at 3; it regenerates when a 4th review is added.
- E2E: a buyer leaves a review and the average and count update; the summary shows the label "AI-generated from customer reviews".

#### 7d: AI taste match

**Done when (brief):** The user answers 3 questions: strong or light, with milk or black, favourite flavour. AI suggests 2 BrewBazaar products with a brewing tip for each

**Scope:** a short quiz with the 3 questions. The server sends the answers and the active, in-stock catalogue to the AI, and checks the reply: exactly 2 suggestions, each a real, active, in-stock BrewBazaar product, each with a brewing tip. A reply that names an unknown or out-of-stock product is rejected or retried.

**Tests**

- Unit: quiz answers schema.
- Integration (stubbed AI): exactly 2 suggestions, both real, active and in stock, each with a tip; a stub reply naming an unknown product is rejected.
- E2E: answering the 3 questions shows 2 product suggestions, each linking to its product page and showing a brewing tip.

#### 7e: Subscription

**Done when (brief):** The user can repeat a product every month. The account page lists active subscriptions

**Scope:**

- A logged-in user subscribes from the product page to a pack (and a grind, for coffee) every month. The subscription stores the shipping address.
- `/account` lists active subscriptions, and the user can cancel one.
- Real monthly orders: a Vercel Cron job calls a protected route, which returns 401 unless the request carries `Authorization: Bearer $CRON_SECRET`. For each active subscription that is due, the route creates a `PAID` order using the mock payment and drops stock in the same transaction, just like checkout.
- The cron run is idempotent per subscription per month: the order's `idempotencyKey` is `sub:<id>:<YYYY-MM>`, so running twice in a month creates no second order.
- If the pack is out of stock, that month is skipped and marked as skipped on the subscription; no order is created and stock isn't touched.

**Tests**

- Integration: a coffee subscription without a grind is rejected; users see only their own subscriptions; a cancelled subscription is no longer listed as active.
- Integration with a mocked date:
  - the cron route without the secret returns 401
  - a due subscription gets one `PAID` order and stock drops
  - a second run in the same month creates nothing
  - the next month creates a new order
  - an out-of-stock pack is skipped and marked, and stock stays ≥ 0
  - cancelled subscriptions are ignored
- E2E: subscribing shows the subscription on `/account`; a logged-out visit to `/account` goes to the login page.

**Gate**

- [x] Every 7a–7e test above passes, locally and against the live URL (re-runs passed: live failures were connection resets and passed on re-run; the live AI summary is pending without an API key)
- [x] All earlier tests still pass; CI green

### Phase 8: Submission

**Goal:** a complete, honest submission.

**Scope**

- README: live URL, tech stack, database, extras, and a test list of 8–10 items marked Pass/Fail, including wrong-use cases (for example coffee without a grind, a declined card, opening another user's order).
- Session logs in `logs/` scrubbed of secrets.

**Gate**

- [x] README complete; every test-list item marked Pass/Fail from a real run
- [x] `logs/` checked for secrets (connection strings, keys, passwords) and clean
- [x] CI green; the live URL works in an incognito window (checked with cookie-less requests)

## Post-submission extras (added after v1.0.0)

Phases 9 and 10 were added after the v1.0.0 submission, in one run on a branch (`phase-9-10`), merged only when green. The earlier rules still apply: money in paise, additive migrations made on the test DB, tests only on the test DB, `AI_PROVIDER=stub` in tests, no secrets printed, and every existing test (including done-when) keeps passing.

### Phase 9: Trust and operations

**9.1 Wrong-price guard, layer 1 (rules)**

- `ProductVariant.minPricePaise` (required; backfilled at 50% of the current price, rounded; set by the seed; admin field with min > 0 and min ≤ price).
- One server function, `priceGuard(lines)`, used by every order path (checkout, subscription first order, subscription cron). It recalculates prices from the database and blocks when any final unit price (after any expiry markdown) is below `minPricePaise`, when the total discount is over 70% of the undiscounted subtotal, or when any unit price is below ₹50 (5,000 paise).
- Blocked: no order, no stock change; the customer sees "This item can't be bought right now. We've alerted the team."; a `PriceAlert` row records the pack, attempted price, reason and time.
- Admin save: a price below the minimum is refused; a 250 g price per gram ≥ the 100 g price per gram, or a change of more than 50%, needs a "Confirm" checkbox. `/admin/price-alerts` lists alerts.

**9.2 Product video**

- `Product.youtubeVideoId` (nullable). The admin form accepts `youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/` and `youtube.com/embed/` links and stores only the 11-character ID.
- Product page: "Watch how it's brewed" below the brewing guide, as a facade (an `i.ytimg.com` thumbnail and a play button; the `youtube-nocookie.com` iframe loads on click). The CSP allows only those two hosts.

**9.3 Order tracking**

- `Order.fulfilmentStatus`: PLACED → PACKED → SHIPPED → OUT_FOR_DELIVERY → DELIVERED, or CANCELLED; `courierName`, `trackingNumber`; an `OrderStatusEvent` table (status, at, by). Payment status is unchanged.
- Admin: order list with filters, and an order page that moves one step forward at a time and saves courier and tracking.
- Customer: a timeline; "Cancel order" only while PLACED, restoring stock to the exact packs (and batches), idempotent. Cancelled orders can't move forward.

### Phase 10: Freshness and AI price check

**10.1 Expiry batches and automatic markdowns**

- `StockBatch` (pack, quantity ≥ 0, expiresAt, receivedAt) and `OrderItemBatch` (allocation). `ProductVariant.stock` stays the total and is always updated in the same transaction as the batches. Migration: one batch per pack holding its current stock, expiring 12 months later.
- Orders take stock first-expiry-first-out (FEFO), skipping expired batches, with the conditional decrement. Cancelling returns quantities to the same batches. Expired batches can't be sold; the daily cron writes them off (logged, rows kept).
- Markdown: if the next batch to sell expires in ≤ 60 days, 10% off; ≤ 30 days, 25% off. Shown with a "Best before soon" badge, the original price struck through and the expiry month; computed on the server per request. `priceGuard` has the final say.
- Admin: add batches on the product form; `/admin/expiry` lists batches expiring within 90 days with units and value at risk.

**10.2 Wrong-price guard, layer 2 (AI)**

- On an admin price save, the AI (server-only, 8 s timeout, Zod-validated `{suspicious, reason}`) gets the product type, origin, pack size, price, minimum and 10 similar catalogue prices. Suspicious → show the reason and require Confirm. Unavailable → "AI check unavailable; rules check only"; never blocks on AI alone.
- The daily cron also scans the catalogue with the AI and writes `PriceAlert` rows with reason "AI". Test stub: suspicious when the price per 100 g is below ₹100.

**Gate (Phases 9 and 10)**

- [ ] Each feature's tests pass (unit, integration, E2E for the new specs), and done-when and core-features still pass
- [ ] lint, typecheck, unit, integration and the dummy-DB build green; CI green on main
- [ ] Migrations applied to production with `prisma migrate deploy`; live smoke and live done-when (1 worker) pass; leftover test data 0

## 7. Quality targets

Phase-specific gates are listed with each phase. These apply throughout:

| Area                            | Target                                                                | Measured by                                          |
| ------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------- |
| Build health                    | lint, typecheck, build: 0 errors; CI green                            | `npm run lint`, `typecheck`, `build`; GitHub Actions |
| Catalogue latency               | production `/products` p95 < 600 ms                                   | `npm run bench:latency`                              |
| Lighthouse `/products` (mobile) | Performance ≥ 85, Accessibility ≥ 90                                  | `npm run bench:lighthouse`                           |
| Seed                            | idempotent, < 15 s per run                                            | `npm run bench:seed`                                 |
| Tests                           | unit, integration and E2E green; E2E also passes against the live URL | `npm test`, `test:integration`, `test:e2e`           |

## 8. Testing strategy

- **Unit** (`npm test`, runs in CI; Vitest, `src/**/*.test.ts`): pure helpers, Zod schemas with negative cases for every rule, and seed-data validity.
- **Integration** (`npm run test:integration`, local only; Vitest, `tests/integration/**/*.test.ts`): runs only against `DATABASE_URL_TEST`; `migrate deploy` and seed in `beforeAll`.
- **E2E** (`npm run test:e2e`; Playwright, `tests/e2e`): user journeys; selects elements by `data-testid` or accessible role. Local runs build and start the app against the test database; with `PLAYWRIGHT_BASE_URL` it tests a deployed site, creating only `e2e+…@example.com` accounts that the teardown deletes.
- **Benchmarks**: re-run every phase, with results in `docs/phase-N-report.md`.

## 9. Environments and deployment

| Variable                          | Purpose                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| `DATABASE_URL`                    | App runtime database (Neon pooled connection string in production)                     |
| `DIRECT_URL`                      | Direct (non-pooled) connection for migrations (from step 1.7)                          |
| `DATABASE_URL_TEST`               | Test database for integration tests                                                    |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`   | Seed the admin user (only when both are set)                                           |
| `PLAYWRIGHT_BASE_URL`, `LHCI_URL` | Point E2E tests and Lighthouse at a deployed URL                                       |
| `ANTHROPIC_API_KEY`               | Anthropic API key for the AI features (Phase 7); server only, never logged             |
| `AI_MODEL`                        | Anthropic model name used by the AI features (Phase 7)                                 |
| `CRON_SECRET`                     | Protects the subscription cron route; Vercel Cron sends it as a Bearer token (Phase 7) |

Vercel builds with `vercel-build` (`prisma generate && prisma migrate deploy && next build`), and its functions run in `sin1` (Singapore), next to the Neon database. Production is seeded once from a developer machine. `.env` is never committed; `.env.example` lists every variable with placeholder values.

## 10. Decisions

1. **Prisma major version: decided, Prisma 6.** The project pins Prisma 6 (6.19.x) so the phase prompts work as written: `url` / `directUrl` in `schema.prisma` and the seed command in `package.json` (`prisma.seed`). Moving to Prisma 7 (`prisma.config.ts`, driver adapters) is out of scope.
2. **Cart uniqueness when grind is NULL: decided in step 1.2.** Postgres treats NULLs as distinct by default, so `@@unique([cartId, variantId, grind])` alone wouldn't stop two lines for the same tea variant. The constraints migration recreates that index, under the same name, with `NULLS NOT DISTINCT`. Prisma shows no drift (the `migrate dev --create-only` check produced an empty migration), and `npm run db:check-constraints` proves a duplicate tea line is rejected. The cart service still merges lines rather than relying on the error.
3. **Payment: decided, synchronous mock.** There's no gateway, no webhook and no `PENDING` status. Checkout checks the card number on the server within the same request: `4242 4242 4242 4242` succeeds and the order is `PAID`; `4000 0000 0000 0002` is declined and the order is `FAILED`, with stock unchanged.
4. **Auth implementation: decided in Phase 2, hand-rolled database sessions.**
   - **Why:** Auth.js credentials only supports JWT sessions, which logout can't invalidate. Better Auth would move `passwordHash` into its own `account` table.
   - **Sessions:** a `session` table stores `HMAC-SHA256(AUTH_SECRET, token)`; the random token lives only in an httpOnly, SameSite=Lax cookie, Secure on HTTPS. Logout deletes the row.
   - **Passwords:** bcryptjs, cost 10, as in the seed.
   - **Rate limits:** live in a Postgres `rate_limit` table, so every serverless instance shares them.
5. **Guest carts:** open. `Cart` belongs to a user, and Phase 2 redirects logged-out users away from `/cart`, so guests log in before adding to the cart unless we add a cookie cart later.
6. **Phase 7 services: decided.**
   - **AI (7c, 7d):** Anthropic API, called only from the server. The model name comes from `AI_MODEL` and the key from `ANTHROPIC_API_KEY`; neither appears in client code or logs. Tests use a stub.
   - **Reverse geocoding (7b):** OpenStreetMap Nominatim (free, no key), called from a server route with a proper User-Agent. A missing postcode and denied permission are handled, and manual entry always works.
   - **Subscriptions (7e):** real monthly orders. A Vercel Cron job calls a route protected by `CRON_SECRET`. The route creates a `PAID` order with the mock payment and drops stock, idempotently per subscription per month; an out-of-stock pack is skipped and marked. Tests use a mocked date.
7. **Who counts as a "buyer" for reviews (7c): decided (confirmed by the user before 7c).** A buyer is a user with a `PAID` order that contains the product.
