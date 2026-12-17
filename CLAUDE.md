# CLAUDE.md: how to work on BrewBazaar

Read `PLAN.md` before starting any task. PLAN.md says what to build, and this file says how. If PLAN.md, this file and a prompt disagree, stop and ask instead of picking one.

Next.js's own agent rules (this Next.js version is newer than your training data; check `node_modules/next/dist/docs/` before using an API):

@AGENTS.md

## Workflow

- Do one step at a time. Don't start the next step or phase until asked.
- Before calling a step done, run the checks it names (at least `npm run lint`, `npm run typecheck`, `npm test`, plus `npm run build` when pages or config changed) and show the real output. If a check fails, say so.
- Never make a check pass by lowering a threshold, skipping a test, or adding `.skip`, `@ts-ignore`, `@ts-expect-error` or `eslint-disable`. Fix the cause, or stop and explain.
- Don't commit or push unless asked. The user reviews and commits after each step.
- At the end of a reply, list any decision you made that the prompt didn't cover.

## Code conventions

- TypeScript strict, no `any`: use `unknown` with narrowing, or Zod.
- Use Server Components by default, and `"use client"` only where interactivity needs it.
- Only `src/server/*`, `prisma/`, `scripts/` and tests touch the database. Use the singleton from `src/lib/db.ts`, and never `new PrismaClient()` anywhere else.
- Validate every external input (form data, route params, search params, request bodies) with Zod at the boundary.
- Use the import alias `@/*` for `src/*`. Prettier owns formatting.
- Accessibility: semantic HTML, labelled inputs, alt text, visible focus, AA colour contrast.
- Add `data-testid` to the elements E2E tests depend on.

## Money

- All money is integer paise (`Int`, field names ending in `Paise`). No floats, and no rupees in the DB or in calculations.
- Format only for display, with `formatPrice` from `src/lib/money.ts` (Intl `en-IN`, INR).
- Compute prices and totals on the server from DB values. Never trust a price or total sent by the client.

## Domain rules

- Product type is `TEA` or `COFFEE`. Coffee has a `roastLevel`; tea's is `null` (DB CHECK + Zod).
- A coffee line in the cart or an order must have a `grind`, and a tea line must have none. This rule spans tables, so it's enforced in `src/server` and tested.
- Every product has exactly two variants: 100 g and 250 g. The 250 g price is more than the 100 g price and less than 2.5× it.
- Stock is never negative. Checkout decrements stock in one transaction with a conditional update (`stock >= quantity`). If stock is short, the order fails; stock never goes below zero.
- Cart quantity is > 0 and at most the available stock.
- A product whose variants are all at stock 0 shows "Sold out" but stays listed. Inactive products (`isActive = false`) are hidden from the shop and can't be added to a cart.
- Order items snapshot `productName`, `sizeGrams`, `grind` and `unitPricePaise`. Order history must render even if the product is gone.
- Each order has a unique `idempotencyKey`. Resubmitting checkout with the same key returns the existing order.
- Taste notes come only from the vocabulary in `src/lib/taste-notes.ts`, with 2–6 per product. To use a new note, add it to the vocabulary first.
- Slugs are unique and kebab-case, and they don't change once published.
- Brew guide ranges: water 50–1000 ml, temperature 60–100 °C, time 30–600 s.

## Database and Prisma

- Change the schema only through `prisma migrate dev` and committed migrations. Never use `prisma db push`, and never edit a migration that has been applied; add a new one.
- Rules that fit in one table also get a DB CHECK constraint (hand-written SQL migration), on top of Zod and service checks.
- DB names are snake_case via `@map` / `@@map`. `user` and `order` are reserved words in Postgres, so double-quote them in raw SQL.
- Tests, resets and destructive scripts run only against `DATABASE_URL_TEST`, never against `DATABASE_URL` (prod). Never run `prisma migrate reset` against prod.
- Seeds must be idempotent: upsert by slug or another natural key.

## Secrets and security

- Never commit `.env` or any secret. Git tracks only `.env.example`, with placeholder values.
- Never print connection strings, passwords or tokens in replies, logs, test output or error messages. Mask values when showing env.
- Hash passwords with bcryptjs (cost 10). Never log or return a hash.
- From Phase 2 on, every protected page, action and API route checks authorisation on the server. Hiding a link doesn't protect anything.
- Session logs in `logs/` are committed to a public repo, so check them for secrets before they're committed.

## Testing

- Unit tests sit next to the code (`src/**/*.test.ts`). Integration tests go in `tests/integration/`, and E2E tests in `tests/e2e/`.
- Every validation rule gets a negative test that proves it rejects bad input.
- E2E tests select by `data-testid` or accessible role and name, never by CSS class.
- Tests must not depend on run order or on data another test created.

## Commits (only when asked)

Use Conventional Commits: `feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`, `perf:`, `ci:`.
