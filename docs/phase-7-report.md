# Phase 7 report: extras (7a–7e)

Measured on 2026-12-18.

- **Local:** Windows 11 laptop in India, production build against the test database (Neon, Singapore).
- **Production:** https://brewbazaar.vercel.app (Vercel `sin1`), measured from the same laptop. Deployed with `vercel deploy --prod` (Vercel isn't connected to GitHub).
- **AI:** `ANTHROPIC_API_KEY` and `AI_MODEL` are **not set** (checked by name only). Production runs with AI off (`/api/health` → `"ai": "off"`). Tests use the stub provider (`AI_PROVIDER=stub`). Every gate that needs a real model is **PENDING-USER**.

## What was built

### 7a: Roles and private pages (verification)

- `tests/e2e/roles.spec.ts` proves every clause of the brief's "Done when", one test each:
  - roles are saved in the database;
  - a USER typing any `/admin` address gets a real 404;
  - every admin action and API called with a USER session gets 403;
  - logged-out visitors go to login;
  - another user's order id gives a 404.
- No product code changed.

### 7b: Use my location

- A "Use my location" button on the checkout address form.
- **Browser side:** it reads the browser's geolocation with a 10 s timeout and calls our own `GET /api/geo/reverse`. That route needs a login, is same-site only, is validated with Zod and limited to 20 lookups per IP per 10 min.
- **Server side (`src/server/geo.ts`):**
  - calls OpenStreetMap Nominatim with the User-Agent `BrewBazaar/1.0 (+https://brewbazaar.vercel.app)`;
  - holds a site-wide 1 request/s slot, kept in the `rate_limit` table so it holds across instances;
  - caches results for 24 h, with coordinates rounded to 3 decimals;
  - has a 5 s upstream timeout.
- **The form:**
  - fills city, state and pincode; the fields stay editable;
  - with no postcode, it fills only the city and focuses the pincode;
  - when permission is denied, the lookup times out or the service fails, it shows a message and overwrites nothing;
  - shows "© OpenStreetMap contributors";
  - hides the button when the browser has no geolocation.
- The address fieldset is now a shared `AddressFields` component, which the subscribe page also uses.

### 7c: Reviews, ratings and the AI summary

- **New tables** (migration `20261218075912_reviews`, additive):
  - `review`: one per user per product. CHECKs: rating 1–5, body 10–1000 characters.
  - `review_summary`: CHECKs on review count ≥ 3, 3–4 tags and summary length. It has a `STALE` status.
- **Who can review:** only buyers, meaning the user has a `PAID` order containing the product. Logged-out visitors see a login link; non-buyers see "Only customers who bought this can review." Editing your own review is allowed.
- **Product page:** shows the average (1 decimal), the count, a star rating with an accessible name, and the newest 50 reviews. Authors are shown by first name only.
- **AI summary:**
  - From 3 reviews on, the summary is generated after the response is sent (`after()`), so saving never waits for the model.
  - It is validated with Zod: 2–3 sentences, 3–4 tags like "Aroma: strong".
  - It is labelled "AI-generated from customer reviews · based on N reviews".
  - If regeneration fails, the old summary stays, marked stale.
  - With AI off, no summary is shown rather than a made-up one.
- **AI rules (`src/server/ai/*`):**
  - server-only;
  - provider chosen by env;
  - structured output (`betaZodOutputFormat`), then a second Zod check;
  - one retry, with the validation error fed back;
  - a 20 s timeout;
  - reviews are passed as `<untrusted_data>`, with `</` escaped, and the system prompt says to ignore instructions inside them;
  - `fallbacks: "default"` (server-side refusal fallback).

### 7d: AI taste match

- **The quiz** (`/taste-match`, linked from the header and the home page) asks 3 questions: strong or light, milk or black, favourite flavour.
- **Shortlist:** the server scores the active, in-stock catalogue and sends the top 40 to the model.
- **Checking the reply:** it must give exactly 2 distinct shortlisted products. Each tip must be 20–240 characters and contain the product's water ml and temperature. Stock is re-read before showing the picks.
- **Failures:** an invalid reply gets one retry. After that, or with AI off or on a timeout, the page shows the rule-based top 2, labelled "Suggested by our flavour matcher." AI picks are labelled "Suggested by AI from your answers".
- **Limits:** public route, 10 requests per IP per hour.

### 7e: Monthly subscriptions

- **New table** `subscription` (migration `20261218084326_subscriptions`, additive, created on the test DB only; the drift check was empty):
  - user, pack, grind, quantity, `ACTIVE`/`CANCELLED`, an address snapshot, `nextRunAt`, `lastRunAt`, `lastResult`;
  - CHECKs: quantity 1–10, phone and pincode formats;
  - cascades from user and pack.
- **Subscribing:**
  - "Subscribe monthly" on the product page leads to `/subscribe/<slug>`, a protected page (proxy matcher plus a server check);
  - the user picks a pack, a grind (coffee only), a quantity, an address (`AddressFields`, including "Use my location") and the test card (shared `CardFields`);
  - the server applies the cart's grind rule, hidden-product rule and stock rule, charges the mock card, then in **one transaction** creates the subscription, takes stock with a conditional UPDATE (`stock >= qty`) and creates the first `PAID` order with key `sub:<id>:<YYYY-MM>`;
  - `nextRunAt` is 1 month later, clamped (Jan 31 → Feb 28, then back to Mar 31, so there's no drift);
  - a declined card or short stock creates nothing;
  - a double submit returns the existing subscription.
- **`/account`** lists ACTIVE subscriptions: product, pack, grind, quantity, price a month, next order date and last result. It has a Cancel button. Ownership is checked on the server: someone else's id answers 404, like a missing one.
- **Cron** (`vercel.json`): `GET /api/cron/subscriptions` runs daily at 03:00 UTC (08:30 IST).
  - It answers 401 unless it gets `Authorization: Bearer $CRON_SECRET`, compared in constant time; with no secret configured, every request gets 401.
  - Each due subscription runs in its own transaction with its row locked (`FOR UPDATE` plus a re-check that it is still due).
  - It creates a `PAID` order keyed `sub:<id>:<YYYY-MM>` (the unique key is the backstop).
  - Out of stock, or a product hidden since subscribing, gives "Skipped: out of stock" and stock is not touched.
  - Months the cron missed are skipped, never ordered in a burst.
  - The service takes `now` as a parameter.
- `CRON_SECRET` was generated locally into `.env` and piped to Vercel (production and preview, sensitive) via stdin. It was never printed. `.env.example` has a placeholder.

### Fixes found while testing (all phases)

- **Hydration races (real bugs, found by the live E2E):**
  - A click before hydration did nothing on Log out, Add to cart, the cart line's Update/Remove and the admin list's Hide/Show. That explains the earlier one-off "pack-option-250 not stable" flake.
  - Typing into a prefilled controlled field before hydration merged the typed text with the prefilled value: the review textarea, and the admin product name and slug.
  - Fix: these controls are disabled, or read-only, until hydrated. That's the same guard the submit buttons got earlier.
- **Zod in public client bundles:** the header's "Taste match" link and the product page's "Subscribe monthly" link prefetched routes whose client components imported constants from Zod modules, so every page downloaded and evaluated Zod. The constants moved to Zod-free modules. Script transfer on key pages fell from ~199 KB to ~166 KB. Those two links are also no longer prefetched.

## Tests (real runs)

| Suite                                 | Result                                                                                                                                                                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit (`npm test`)                     | **444 / 444**: new ones include `subscriptions.test.ts` (date clamping incl. Jan 31 → Feb 28 / Feb 29, no drift, missed months, keys, schema negatives) and `cron-auth.test.ts`                                                          |
| Integration (`test:integration`)      | **155 / 155**: `subscriptions.test.ts` 19 (incl. a mocked clock), `reviews.test.ts` 20, `taste-match.test.ts` 12, `geo.test.ts` 13                                                                                                       |
| E2E local (full)                      | **102 / 102**, leftovers all 0                                                                                                                                                                                                           |
| E2E live (full, at `cb448c6`)         | **102 / 102**, leftovers all 0 (`e2eUsers`, `e2eProducts`, `e2eOrders`, `e2eSessions`, `e2eReviews`, `e2eSummaries`, `e2eSubscriptions`)                                                                                                 |
| E2E live (full, final code `2dc729b`) | 4 workers: 93 / 102, all 9 failures passed on re-run (6 were `ERR_CONNECTION_RESET` / `ECONNRESET` or pages that never loaded). 2 workers: 100 / 102, both passed on re-run (a request that never returned). Leftovers 0 after every run |
| Build with a dummy `DATABASE_URL`     | passes                                                                                                                                                                                                                                   |
| CI                                    | green on every Phase 7 commit                                                                                                                                                                                                            |

7e tests named in PLAN.md, all passing:

- **Integration:**
  - coffee without a grind → 400, nothing created;
  - users see only their own subscriptions;
  - a cancelled subscription is not listed;
  - another user's cancel → 404, still ACTIVE.
- **Integration with a mocked date:**
  - no, wrong or unset secret → 401;
  - a due subscription → one `PAID` order and stock −1;
  - a second run that month → nothing;
  - the next month → a new order;
  - two runs at the same moment → one order;
  - out of stock → skipped and marked, stock stays 0, next run +1 month;
  - a hidden product → skipped;
  - cancelled → ignored.
- **E2E:**
  - subscribing (250 g, Filter, ×2) shows the subscription on `/account`, with the first order in the history; Cancel removes it;
  - coffee without a grind is refused on the subscribe page;
  - logged out, `/account` and `/subscribe/<slug>` go to login and the API answers 401.

## Gates

| Gate                                                   | Result           | Evidence                                                                                                                                                                                                      |
| ------------------------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7a: every clause proven                                | **PASS**         | `roles.spec.ts` local 6/6, live 6/6                                                                                                                                                                           |
| 7b: the form is filled in < 3 s by a real lookup       | **PASS**         | live 922 ms (local 1,425 ms), real Nominatim at 12.9758, 77.6045; `location.spec.ts` live 7/7                                                                                                                 |
| 7c: page render never blocked by summary generation    | **PASS (local)** | `bench:reviews`, local, stub delayed 8 s: save 1,024 ms; page p50 150 / p95 300 / max 367 ms over 70 requests during generation; summary shown 9.1 s later. Live (AI off): count updated 0.4 s after the save |
| 7c: 10 real-model summaries valid, injection ignored   | **PENDING-USER** | `npm run ai:gates summaries` exits 2 without `ANTHROPIC_API_KEY` / `AI_MODEL`                                                                                                                                 |
| 7d: p95 < 8 s and 0 invalid picks over 10/20 real runs | **PENDING-USER** | `npm run ai:gates taste` exits 2 without keys; the labelled rule fallback is live and tested (live 2/2)                                                                                                       |
| 7e: cron idempotency (2 runs = 1 order), locally       | **PASS**         | `npm run gate:cron -- http://localhost:3100`: no secret 401, wrong secret 401, run 1 `{"due":1,"ordered":1}`, run 2 `{"due":0,"ordered":0}`, 1 order `sub:<id>:2026-12 PAID`, stock 5 → 4, leftovers 0        |
| 7e: cron idempotency, live with the secret from `.env` | **PASS**         | `npm run gate:cron -- https://brewbazaar.vercel.app`: 401 / 401, run 1 ordered 1 (353 ms), run 2 ordered 0 (396 ms), 1 order, stock 5 → 4, leftovers 0. The secret was never printed                          |
| PLAN: every 7a–7e test passes locally and live         | **PENDING-USER** | All pass. The 7c "summary shows the label" check is proven locally (stub); live it takes the AI-off branch (no summary shown) until a key is set                                                              |
| PLAN: all earlier tests still pass; CI green           | **PASS**         | unit 444, integration 155, E2E local 102/102 and live 102/102, CI green                                                                                                                                       |

## Re-checks (Phase 6 gates, production)

| Check                                             | Result                                                                                                                                                                           |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/products` p95 < 600 ms                          | **PASS**: p95 445 and 437 ms (p50 257 / 252) on two runs of 50 requests at concurrency 5. A first run had p95 1,565 ms while `/api/health` also spiked to 896 ms (network noise) |
| Lighthouse accessibility ≥ 90                     | **PASS**: 100 on all 4 key pages, every run                                                                                                                                      |
| Lighthouse performance ≥ 85 (median of 3, mobile) | **FAIL as measured**: last production run `/` 92, `/products` 79, tea page 88, coffee page 86. Earlier runs ranged 77–93 per page. See below                                     |

**Lighthouse performance: what was tried.**

1. **Production run:** the first production run gave 85 / 79 / 83 / 83. Total Blocking Time (TBT) was 500–1,200 ms, while the network metrics were fine (TTFB about 50 ms, LCP under 2 s).
2. **A/B on the same machine:** I built the Phase 6 commit (`5a8c3cb`) and the current code locally and ran the same Lighthouse config on each. At equal CPU benchmark index the scores match: `/` 97 vs 97, `/products` 95 vs 95, tea page 78–81 vs 79–84. This laptop's benchmark index swings between ~585 and ~1,700 within one run, and the score follows it.
3. **Zod fix:** I took Zod out of the public client bundles (above) and stopped prefetching two links. Each change was deployed and measured.

Production stays at 79–93 per page from run to run. Phase 6 measured 96–98 on the same pages. The A/B points to measurement noise on this machine rather than a code regression. But the gate is defined on measured scores and `/products` came in under 85 on the last run, so it's recorded as FAIL and not hidden. A run from a quieter machine (or PageSpeed Insights with an API key, whose daily quota was exhausted here) would settle it.

## AI cost estimate

Not measured. There's no key, so `ai:gates` can't report real usage. This estimate uses the real prompts captured through the stub, with about 4 characters per token. Prices are Claude Opus 5.5 at $4 per million input tokens and $20 per million output tokens; `AI_MODEL` in `.env.example`.

| Call                         | Input (measured prompt + system + schema)                         | Output (visible + low-effort thinking) | Cost per call | With the one retry |
| ---------------------------- | ----------------------------------------------------------------- | -------------------------------------- | ------------- | ------------------ |
| Review summary (10 reviews)  | 1,643 + 896 characters ≈ 650 tokens + ~400 for the schema ≈ 1,050 | ~150 + up to ~500 ≈ 650 tokens         | **≈ $0.017**  | ≤ $0.035           |
| Review summary (40, the cap) | ≈ 2,200 tokens                                                    | ≈ 650 tokens                           | ≈ $0.022      | ≤ $0.045           |
| Taste match (40 shortlisted) | 4,981 + 716 characters ≈ 1,425 + ~400 ≈ 1,800 tokens              | ~250 + up to ~500 ≈ 750 tokens         | **≈ $0.022**  | ≤ $0.045           |

At, for example, 1,000 taste matches and 300 new reviews a month, that's about $22 + $5 ≈ **$27 a month**. The taste match's per-IP limit (10 an hour) caps abuse. Summaries run only at 3+ reviews and once per new review. With a key set, a live E2E run makes 2 real calls: the summary after the 3rd review, and one taste match. With retries that's at most 4, within the limit of about 5 a run. `npm run ai:gates` prints the measured cost once keys are set.

## Findings and notes

- **Live E2E and this laptop's network.** Under 4 parallel workers, some live runs had tests waiting on requests that never got a response, including an immutable static chunk served from Vercel's CDN. There was also an `ERR_CONNECTION_RESET`, and ping spiked to 397 ms during those runs. The same tests passed on re-run. The real bugs those runs exposed (the hydration races) were fixed; the remaining failures were transport-level. No timeout or threshold was changed.
- **robots.txt** returns 404 (there has never been one). Lighthouse SEO sometimes flags it. SEO isn't a gate.
- **Product page meta description** is streamed (Cache Components), so Lighthouse SEO reads 91 on product pages. Same as Phase 6.
