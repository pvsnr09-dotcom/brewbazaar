# BrewBazaar: Project Plan

> "Loose tea & coffee, chosen by taste"

This file says **what** we're building and in what order. `CLAUDE.md` says **how** to work on it.

## 1. Product

BrewBazaar is an online shop for loose-leaf tea and coffee that sells in India (prices in INR). Shoppers browse about 30 teas and coffees, choose by taste notes, origin and roast, pick a size (and a grind for coffee), add items to a cart and check out. Admins manage the catalogue, stock and orders.

### Users

| Who | Can do |
| --- | --- |
| Guest | Browse the catalogue and view products |
| Customer (`USER`) | Everything a guest can, plus cart, checkout and order history |
| Admin (`ADMIN`) | Everything a customer can, plus create and edit products, manage stock, view all orders |

### Not in scope (for now)

- A real payment gateway (see Open decisions)
- Multiple currencies, international shipping
- Pack sizes other than 100 g and 250 g
- Reviews, wishlists, coupons (candidates for "Beyond the minimum")

## 2. Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js (latest stable), App Router, Server Components, TypeScript strict |
| Styling | Tailwind CSS with theme colours: cream background, deep brown text, green accent (tea), amber accent (coffee) |
| Database | PostgreSQL on Neon: `brewbazaar` (prod) and `brewbazaar_test` (tests) |
| ORM | Prisma, with committed migrations; CHECK constraints in hand-written SQL migrations |
| Validation | Zod, shared by server code and forms |
| Auth (Phase 2) | Email + password, bcryptjs (cost 10), roles `USER` / `ADMIN` |
| Unit and integration tests | Vitest + @vitest/coverage-v8 |
| E2E tests | Playwright (Chromium) |
| Benchmarks | autocannon (latency), Lighthouse CI, seed-idempotency script |
| Hosting | Vercel (app) + Neon (database) |
| CI | GitHub Actions: lint, typecheck, unit tests, build |

## 3. Architecture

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
docs/               phase reports (phase-N-report.md)
logs/               exported Claude Code session logs
```

- Pages and route handlers get data through functions in `src/server/*`. Components never import Prisma.
- Mutations (from Phase 2 on) go through Server Actions or route handlers that validate input with Zod and then call `src/server/*`.
- When a rule fits in one table, a DB CHECK constraint enforces it. Rules that span tables (grind vs product type, stock decrement, order totals) live in `src/server` and have tests.

## 4. Data model (core)

Conventions:
- Models and fields are camelCase in TypeScript, and tables and columns are snake_case in the DB (`@map` / `@@map`). Table names are singular: `user`, `product`, `product_variant`, `cart`, `cart_item`, `order`, `order_item`.
- Every `id` is a `String` with `@default(cuid())`.
- Money is always `Int` paise, in fields named `...Paise`.
- `createdAt` defaults to `now()`, and `updatedAt` uses `@updatedAt`.

### Enums

| Enum | Values |
| --- | --- |
| `Role` | `USER`, `ADMIN` |
| `ProductType` | `TEA`, `COFFEE` |
| `RoastLevel` | `LIGHT`, `MEDIUM`, `MEDIUM_DARK`, `DARK` |
| `Grind` | `WHOLE_BEAN`, `FILTER`, `ESPRESSO` |
| `OrderStatus` | `PAID`, `FAILED`, `CANCELLED` |

### User

| Field | Type | Notes |
| --- | --- | --- |
| id | String | cuid |
| email | String | unique; stored lower-cased |
| passwordHash | String | bcryptjs, cost 10 |
| name | String? | |
| role | Role | default `USER` |
| createdAt, updatedAt | DateTime | |

Relations: `cart` (0..1), `orders` (0..n).

### Product

| Field | Type | Notes |
| --- | --- | --- |
| id | String | cuid |
| slug | String | unique, kebab-case, stable once published |
| name | String | |
| type | ProductType | |
| origin | String | country, plus region where sensible, e.g. "India, Darjeeling" |
| description | String | 1–2 sentences |
| tasteNotes | String[] | 2–6 entries from the controlled vocabulary |
| roastLevel | RoastLevel? | required for COFFEE, null for TEA (DB CHECK) |
| imageUrl | String | e.g. `/products/<slug>.svg` |
| brewWaterMl | Int | water per serving |
| brewTempC | Int | |
| brewTimeSec | Int | |
| isActive | Boolean | default `true`; inactive products are hidden from the shop |
| createdAt, updatedAt | DateTime | |

Indexes: `type`, `origin`, `isActive`. Relations: `variants` (1..n).

### ProductVariant

| Field | Type | Notes |
| --- | --- | --- |
| id | String | cuid |
| productId | String | FK to Product, `onDelete: Cascade` |
| sizeGrams | Int | 100 or 250 (DB CHECK) |
| pricePaise | Int | > 0 (DB CHECK) |
| stock | Int | >= 0 (DB CHECK) |

Unique: `(productId, sizeGrams)`.

### Cart

| Field | Type | Notes |
| --- | --- | --- |
| id | String | cuid |
| userId | String | unique (one cart per user), FK to User, `onDelete: Cascade` |
| createdAt, updatedAt | DateTime | |

### CartItem

| Field | Type | Notes |
| --- | --- | --- |
| id | String | cuid |
| cartId | String | FK to Cart, `onDelete: Cascade` |
| variantId | String | FK to ProductVariant, `onDelete: Cascade` |
| grind | Grind? | required for coffee, null for tea (service layer) |
| quantity | Int | > 0 (DB CHECK) |

Unique: `(cartId, variantId, grind)`. See Open decision 2 about NULL grind.

### Order

| Field | Type | Notes |
| --- | --- | --- |
| id | String | cuid |
| userId | String | FK to User (orders are kept: `onDelete: Restrict`) |
| status | OrderStatus | set explicitly at checkout |
| totalPaise | Int | computed on the server from DB prices |
| fullName, phone, line1, city, state, pincode | String | shipping address |
| line2 | String? | |
| paymentRef | String? | reference from the (mock) payment step |
| idempotencyKey | String | unique; a repeated checkout returns the existing order |
| createdAt | DateTime | |

Index: `userId`.

### OrderItem

| Field | Type | Notes |
| --- | --- | --- |
| id | String | cuid |
| orderId | String | FK to Order, `onDelete: Cascade` |
| variantId | String? | FK to ProductVariant, `onDelete: SetNull` |
| productName | String | snapshot |
| sizeGrams | Int | snapshot |
| grind | Grind? | snapshot |
| unitPricePaise | Int | snapshot |
| quantity | Int | > 0 (DB CHECK) |

The snapshot fields mean order history still renders after a product is edited or deleted.

### Database CHECK constraints (separate SQL migration after `init`)

| Table | Constraint |
| --- | --- |
| product | `(type = 'TEA' AND roast_level IS NULL) OR (type = 'COFFEE' AND roast_level IS NOT NULL)` |
| product_variant | `stock >= 0`, `price_paise > 0`, `size_grams IN (100, 250)` |
| cart_item | `quantity > 0` |
| order_item | `quantity > 0` |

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

## 5. Phases

Each phase ends with an exit gate, and the next phase starts only after every box is ticked. Session logs are exported to `logs/NN-phaseN-<topic>.md` after each session.

### Phase 1: Foundation, data model, seed, read-only catalogue, deploy

**Goal:** a deployed public site where `/products` lists 30 teas and coffees from Postgres, with the full core schema in place and CI running.

| Step | Scope |
| --- | --- |
| 1.1 | Scaffold Next.js and tooling (Prettier, Vitest, Playwright, Zod, Prisma, tsx), CI workflow, landing page, `formatPrice` + tests |
| 1.2 | Prisma schema (full core model), `init` migration, CHECK-constraints migration, `src/lib/db.ts`; apply to prod and test DBs |
| 1.3 | Seed data: 15 teas + 15 coffees in `prisma/seed-data/products.ts`, idempotent `prisma/seed.ts`, admin user from env, generated SVG images |
| 1.4 | Zod product schema, unit tests (including negative cases), integration test for `getProducts()` against the test DB |
| 1.5 | `/products` grid, placeholder `/products/[slug]`, `loading.tsx`, empty state, `/api/health`, Playwright E2E |
| 1.6 | Benchmarks (latency, Lighthouse, seed idempotency) and `docs/phase-1-report.md` with real numbers |
| 1.7 | Vercel + Neon deployment (`vercel-build`, `DIRECT_URL`), README skeleton, production verification |

**Exit gate**

- [ ] `lint`, `typecheck`, `build`: 0 errors; CI is green on GitHub
- [ ] Unit tests pass, including the negative validation cases
- [ ] Integration tests pass against the test DB
- [ ] E2E passes locally and against the live URL
- [ ] Seed is idempotent, < 15 s per run
- [ ] Production `/products` p95 < 600 ms
- [ ] Lighthouse `/products`: Performance ≥ 85, Accessibility ≥ 90
- [ ] Live URL opens in an incognito window with 30 products showing
- [ ] `docs/phase-1-report.md` committed with real numbers
- [ ] Session logs exported to `logs/`, checked for secrets, committed
- [ ] `.env` is not in git (`git ls-files | grep .env` shows only `.env.example`)

### Phase 2: Auth, roles, route protection

Sign-up, log-in and log-out with email and password; `USER` and `ADMIN` roles; server-side protection for account and admin routes. Detailed steps will come with the Phase 2 prompts.

### Phases 3–5 (outline, to be replaced with the real scope when those prompts arrive)

- **Phase 3, product detail and browsing:** full `/products/[slug]` page with a size picker, a grind picker for coffee, stock state and the brew guide; catalogue filters (type, origin, taste notes, roast).
- **Phase 4, cart, checkout, orders:** cart lines with grind rules, checkout with address, idempotent order creation, stock decrement, order history.
- **Phase 5, admin:** product create and edit (reusing `src/lib/validation/product.ts`), stock edits, activate and deactivate, order list; edits call `revalidatePath`.
- **Later, beyond the minimum:** to be decided.

## 6. Quality targets

| Area | Target | Measured by |
| --- | --- | --- |
| Build health | lint, typecheck, build: 0 errors; CI green | `npm run lint`, `typecheck`, `build`; GitHub Actions |
| Catalogue latency | production `/products` p95 < 600 ms | `npm run bench:latency` |
| Lighthouse `/products` (mobile) | Performance ≥ 85, Accessibility ≥ 90 | `npm run bench:lighthouse` |
| Seed | idempotent, < 15 s per run | `npm run bench:seed` |
| Tests | unit, integration and E2E green; E2E also passes against the live URL | `npm test`, `test:integration`, `test:e2e` |

## 7. Testing strategy

- **Unit** (Vitest, `src/**/*.test.ts`): pure helpers, Zod schemas with negative cases for every rule, and seed-data validity.
- **Integration** (Vitest, `tests/integration/**/*.test.ts`): runs only against `DATABASE_URL_TEST`; `migrate deploy` and seed in `beforeAll`.
- **E2E** (Playwright, `tests/e2e`): user journeys; selects elements by `data-testid` or accessible role; targets `PLAYWRIGHT_BASE_URL` when it's set.
- **Benchmarks**: re-run every phase, with results in `docs/phase-N-report.md`.

## 8. Environments and deployment

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | App runtime database (Neon pooled connection string in production) |
| `DIRECT_URL` | Direct (non-pooled) connection for migrations (from step 1.7) |
| `DATABASE_URL_TEST` | Test database for integration tests |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seed the admin user (only when both are set) |
| `PLAYWRIGHT_BASE_URL`, `LHCI_URL` | Point E2E tests and Lighthouse at a deployed URL |

Vercel builds with `vercel-build` (`prisma generate && prisma migrate deploy && next build`). Production is seeded once from a developer machine. `.env` is never committed; `.env.example` lists every variable with placeholder values.

## 9. Open decisions

1. **Prisma major version.** Prisma 7 moves datasource URLs and seed config into `prisma.config.ts` and needs a driver adapter. The phase prompts assume Prisma 6-style config (`url` / `directUrl` in `schema.prisma`, `prisma.seed` in `package.json`). Decide in step 1.1: pin Prisma 6, or adapt the prompts to Prisma 7.
2. **Cart uniqueness when grind is NULL.** Postgres treats NULLs as distinct, so `@@unique([cartId, variantId, grind])` won't stop two lines for the same tea variant. Options: the cart service merges lines (always needed anyway), and/or `NULLS NOT DISTINCT` on that index in the constraints migration (Postgres 15+). Decide in step 1.2.
3. **Payment.** `OrderStatus` has no `PENDING`, which suggests a mocked synchronous payment step at checkout. Confirm before Phase 4.
4. **Auth implementation** (Auth.js credentials or hand-rolled sessions). Decide in Phase 2.
5. **Guest carts.** `Cart` belongs to a user, so guests must log in before adding to the cart unless we add a cookie cart later. Confirm before Phase 4.
