# Phase 5 report: admin

Measured on 2026-12-18.

- **Local:** Windows 11 laptop in India, production build (`next build` + `next start`) against the **test** database `brewbazaar_test` (Neon, Singapore).
- **Production:** https://brewbazaar.vercel.app (Vercel `sin1`, next to the Neon database `brewbazaar`), measured from the same laptop.

Vercel still isn't connected to GitHub, so production was deployed with `vercel deploy --prod` after each push.

## What was built

- **`/admin/products`**: every product, hidden ones included, sorted by name.
  - Search covers name, slug and origin. There's also a type filter. Both live in the URL as a plain GET form, so they work without JavaScript.
  - Each row shows the price and stock for **each pack** (100 g and 250 g), visible/hidden state, an Edit link and a Hide/Show button.
  - A saved product is confirmed with a link to its store page.
- **`/admin/products/new`** and **`/admin/products/[id]/edit`**: one form (`ProductForm`), validated by `parseProductForm` in `src/lib/validation/product.ts` in the browser and again in the route handler, so both give the same messages.
  - Fields: name, slug, type, roast (shown and required only for coffee), origin, description, taste notes (2–6 checkboxes from the vocabulary), brew guide, an optional image URL, and price (₹) and stock for both packs.
  - The slug follows the name on create until the admin edits it. On edit it's shown as fixed text, and the API rejects a different slug with 400.
  - Prices are typed in rupees and converted to integer paise by parsing the text, so no floating-point maths is involved (`"1.15"` → 115). The 250 g price must be more than the 100 g price and less than 2.5× it.
  - Every error shows at once: cross-field rules (coffee roast, 250 g price ratio) are checked on the raw input, because Zod skips an object's refinements when any field fails. Focus moves to the first invalid field.
  - Images: an https URL, or a committed placeholder per type and roast (`public/products/_placeholder-{tea,coffee-light,coffee-medium,coffee-medium-dark,coffee-dark}.svg`, made by `npm run images:generate`). An existing built-in image is kept when the field is left empty. Nothing is written at runtime.
  - Saving recomputes `origin_countries` and expires the `products` and `product:<slug>` cache tags (`revalidateTag(…, { expire: 0 })`). `updateTag` is for Server Actions only, and these are route handlers.
- **`/admin/orders`**: every customer's orders, newest first, 50 per page, with a status filter. Each shows customer email, snapshot items, total, date (IST) and payment reference.
- **Access:** every admin page calls `requireAdmin` (logged out → login; other roles → not found). The proxy answers non-admins with a real 404 first. Every admin API calls `requireAdminApi`: 401 logged out, 403 for other roles and for cross-site writes.
- **APIs:** `GET/POST /api/admin/products`, `GET/PATCH /api/admin/products/[id]`, `POST /api/admin/products/[id]/visibility`, `GET /api/admin/orders`.

## Results

| Check                               | Command                                                        | Target                       | Local                                                                   | Production                                                                                                | Result   |
| ----------------------------------- | -------------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------- |
| Lint                                | `npm run lint`                                                 | 0 errors                     | 0 errors, 0 warnings                                                    | CI green                                                                                                  | PASS     |
| Typecheck                           | `npm run typecheck`                                            | 0 errors                     | 0 errors                                                                | CI green                                                                                                  | PASS     |
| Unit tests                          | `npm test`                                                     | all pass                     | 344/344 (79 new)                                                        | CI green                                                                                                  | PASS     |
| Integration tests                   | `npm run test:integration`                                     | all pass                     | 91/91 (25 new)                                                          | n/a (test DB only)                                                                                        | PASS     |
| Build without a database            | `DATABASE_URL=…ci… npm run build`                              | builds, no DB access         | builds; `/` still `○` static; admin pages `◐`                           | CI green                                                                                                  | PASS     |
| E2E                                 | `npm run test:e2e`                                             | all pass, 0 leftovers        | 42/42 (7 new); teardown left 0 e2e users, products, orders and sessions | 42/42 against the live URL; teardown left 0                                                               | PASS     |
| **Gate: new product visible < 5 s** | `bench:admin -- visible https://brewbazaar.vercel.app`         | < 5 s after the save returns | n/a                                                                     | 5 runs: save 152–365 ms; in `/products` search after 198–368 ms; own page after 707–1,316 ms. Worst 1.3 s | **PASS** |
| Same, from the browser test         | E2E "The admin adds a new product and it appears on the store" | < 5 s                        | 1.1 s                                                                   | 2.3 s (includes full page loads while polling)                                                            | PASS     |
| **Gate: admin product list < 1 s**  | `bench:admin -- list https://brewbazaar.vercel.app`            | p95 < 1,000 ms               | n/a                                                                     | 20 requests: p50 673 / p95 742 / p99 767 ms, 0 failures (whole streamed page, India → Singapore)          | **PASS** |
| Production spot checks              | `curl`                                                         | as listed                    | n/a                                                                     | `/admin/products`, `/admin/orders` 307 → login; `/api/admin/products` 401; placeholder SVG 200            | PASS     |

## Tests

- **Unit:** `slugify` (accents, `&`, punctuation, length cap); `rupeesToPaise` / `paiseToRupees` (exact decimals, round trip, 9 rejected forms); the admin form (34 negative cases, one per rule, plus "every error at once"); admin query params; placeholder selection, and every placeholder file exists.
- **Integration (route handlers, test DB):**
  - Create a tea and a coffee: paise, placeholder or https image, `origin_countries` synced, visible through the origin filter, cache tags expired.
  - 10 invalid inputs → 400 with a field error and nothing saved; a duplicate slug → 409; client-sent `pricePaise`, `id` and `isActive` are ignored.
  - Edit price, stock and origin (countries re-synced, built-in image kept); a different slug → 400 with nothing changed; the same slug accepted; invalid edit → 400 with nothing changed; unknown or malformed id → 404.
  - Hide → gone from the store and still listed for the admin; show again; bad body → 400.
  - The admin list shows stock per pack, hidden products and filters. The orders list is newest first with email, snapshot items and the status filter.
  - A USER gets 403 on all 6 admin APIs and nothing changes; logged out → 401; a cross-site write → 403.
- **E2E:**
  - **"The admin adds a new product and it appears on the store"**: the admin list (search, stock per pack), the store search and the product's own page (roast, price, placeholder image).
  - Form errors all shown, focus on the first, nothing saved.
  - The admin edits a price, and the product page shows ₹312.50 and "Only 3 left".
  - Hiding a product → real 404 and gone from search, then shown again.
  - The orders list shows a test order with customer, status, total and items.
  - A USER gets 404 on all 5 admin pages and 403 on all 6 admin APIs.
  - Logged out → login.
- **Fixture change:** global setup now also creates an e2e ADMIN (`e2e+…-admin@example.com`, random password, deleted by the teardown) and two admin-only e2e- products. The existing "an ADMIN can open /admin" test uses that account, so it no longer skips when `ADMIN_EMAIL` / `ADMIN_PASSWORD` aren't set.

## Findings and fixes

- **The first live run failed 1 test (41/42):** after Save, the browser was still on "Saving…" when the test's 5 s URL wait ended. `bench:admin` showed the save itself takes 152–365 ms. The form called `router.refresh()` right after `router.push()`, so the list could be fetched twice, and the first hit on a fresh deployment met a cold start. **Fix:** push only (the list is dynamic, so it's fetched fresh). The test's navigation wait is now 15 s for cold starts. The 5 s gate is timed separately and wasn't changed. After redeploying: 42/42 live.
- **Cross-field errors were hidden when other fields failed** (local E2E). Zod skips an object's `superRefine` when any field fails. **Fix:** compare fields on the raw input, so the roast and price-ratio errors always show. Covered by a unit test.
- **Local test runner flake (environment, not code):** Vitest failed with `Cannot read properties of undefined (reading 'config')` when the shell's working directory used a lowercase drive letter (`c:\…`, which Git Bash gives after `cd /c/…`). Node then loads two copies of Vitest. From `C:\…` it passed 3 of 3, and from `c:\…` it failed 3 of 3. All runs in this report use `C:\…`. CI (Linux) can't hit it.

## Phase 5 exit gate

| Gate item                                                              | Status | Evidence                                                                                                        |
| ---------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------- |
| A new product is visible on the store within 5 s of saving (live URL)  | PASS   | `bench:admin visible`: worst 1.3 s over 5 runs; live E2E 2.3 s including page loads                             |
| All tests above pass; CI green                                         | PASS   | Unit 344/344, integration 91/91, E2E 42/42 locally and live (0 leftovers); CI green for `caa57c7` and `49f25ec` |
| Admin product list < 1 s in production (added by the Phase 5–7 prompt) | PASS   | p95 742 ms over 20 requests                                                                                     |
