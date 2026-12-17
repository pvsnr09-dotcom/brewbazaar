# Phase 1 report: foundation, data model, seed, read-only catalogue, deploy

Measured on 2026-12-17.

- **Local:** Windows 11 laptop in India, `next build` + `next start` (production mode), talking to Neon Postgres 18 in Singapore (`aws-ap-southeast-1`) over the internet, about 65 ms round trip.
- **Production:** https://brewbazaar.vercel.app, with Vercel functions in `sin1` (Singapore) next to the same Neon region. Production numbers were measured from the same laptop in India, so they include the home internet connection and the Mumbai edge → Singapore hop.

## Results

| Check                           | Command                                                                              | Threshold                                       | Local result                                                  | Production result                                         | Pass/fail                        |
| ------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------- |
| Lint                            | `npm run lint`                                                                       | 0 errors                                        | 0 errors                                                      | CI run 50122243652 green                                  | PASS                             |
| Typecheck                       | `npm run typecheck`                                                                  | 0 errors                                        | 0 errors                                                      | CI green                                                  | PASS                             |
| Unit tests                      | `npm test`                                                                           | all pass                                        | 81/81                                                         | CI green                                                  | PASS                             |
| Integration tests               | `npm run test:integration`                                                           | all pass                                        | 10/10 against `brewbazaar_test`                               | n/a (local only)                                          | PASS                             |
| Build without a database        | `DATABASE_URL=… DIRECT_URL=postgresql://ci:ci@localhost:5432/ci npm run build`       | builds, no DB access                            | builds; no Prisma or connection lines in the log              | CI green (dummy URLs)                                     | PASS                             |
| E2E                             | `npm run test:e2e` (production: `PLAYWRIGHT_BASE_URL=https://brewbazaar.vercel.app`) | all pass                                        | 9/9                                                           | 9/9                                                       | PASS                             |
| Seed idempotent                 | `npm run bench:seed`                                                                 | identical data after both runs; each run ≤ 15 s | 6.8 s and 5.8 s; identical counts and price/stock fingerprint | n/a (test DB only)                                        | PASS                             |
| Latency `/`                     | `npm run bench:latency -- <base>/ … --p95 600`                                       | p95 < 600 ms                                    | p50 8 / p95 13 / p99 17 ms                                    | p50 54 / p95 184 / p99 189 ms                             | PASS                             |
| Latency `/products` (exit gate) | same run                                                                             | p95 < 600 ms                                    | p50 103 / p95 150 / p99 167 ms                                | p95 416 → 409 → 358 ms (3 runs)                           | PASS                             |
| Latency `/products/assam-ctc`   | same run                                                                             | p95 < 600 ms                                    | p50 70 / p95 78 / p99 90 ms                                   | p95 1356 → 19958 (5 client-side errors) → 278 ms (3 runs) | MIXED: passes warm; see findings |
| Latency `/api/health`           | same run                                                                             | p95 < 600 ms                                    | p50 64 / p95 67 / p99 67 ms                                   | p95 852 → 242 → 215 ms (3 runs)                           | MIXED: passes warm; see findings |
| Lighthouse `/`                  | `npm run bench:lighthouse` (production: `LHCI_URL=…`)                                | performance ≥ 85, accessibility ≥ 90            | performance 98, accessibility 100                             | performance 99, accessibility 100                         | PASS                             |
| Lighthouse `/products`          | same run                                                                             | performance ≥ 85, accessibility ≥ 90            | performance 99, accessibility 100                             | performance 97, accessibility 100                         | PASS                             |

Lighthouse detail (median runs):

| Page        | Local                        | Production                   |
| ----------- | ---------------------------- | ---------------------------- |
| `/`         | LCP 0.8 s, CLS 0, TBT 160 ms | LCP 0.9 s, CLS 0, TBT 140 ms |
| `/products` | LCP 0.9 s, CLS 0, TBT 100 ms | LCP 1.4 s, CLS 0, TBT 200 ms |

Best practices and SEO were 100 everywhere.

Production spot checks, all from a plain `curl` with no cookies:

| Request                        | Result                                                       |
| ------------------------------ | ------------------------------------------------------------ |
| `GET /api/health`              | 200 `{"status":"ok","db":"ok",…}`, `Cache-Control: no-store` |
| `GET /products/does-not-exist` | 404, with the not-found page                                 |
| `GET /products/assam-ctc.svg`  | 200 `image/svg+xml`                                          |
| `GET /` and `GET /products`    | 200 with no Vercel login wall (30 product cards in the HTML) |

`X-Vercel-Id: bom1::sin1` confirms the request entered at the Mumbai edge and ran in Singapore.

## How the benchmarks run

- **Latency** (`scripts/bench-latency.ts`, autocannon): 3 sequential warm-up requests per URL (excluded), then 50 requests with 5 concurrent connections. The script reports p50/p95/p99 from every response time, plus non-2xx and error counts. It fails if any p95 is over the threshold or any request fails.
- **Lighthouse** (`scripts/bench-lighthouse.ts` + `lighthouserc.json`): mobile form factor with Lighthouse's default throttling, 3 runs per URL, asserted on the median run. Without `LHCI_URL` it builds and starts a local production server.
- **Seed** (`scripts/check-seed-idempotent.ts`): refuses to run unless connected to `brewbazaar_test`. It runs the default (create-only) seed twice and compares counts plus a hash of every pack's price and stock. Timings are wall time, including Prisma CLI start-up.

## Findings and fixes

### Local latency: cold database connections (fixed)

The first local run **failed** on `/products/assam-ctc` (p95 626 ms). `/api/health` scraped under at 575 ms, then failed at 625 ms on a later cold run.

- **Cause:** cold database connections. Each new TLS + Postgres connection from India to Singapore costs about 450 ms. With 5 concurrent connections, the pools had to open about 4 new connections during the measured requests. The product page paid this twice, because the proxy and the page each have their own Prisma client.
- **Proof:** re-running the identical benchmark on the now-warm server gave p95 166 ms (product page) and 139 ms (health).

**Fixes** (the thresholds and the benchmark itself were not changed):

1. `src/proxy.ts` remembers _positive_ slug lookups for 30 s, so busy product pages don't need a database round trip each. The page itself was already served from `"use cache"`. Unknown slugs are never cached, so new products are never wrongly 404'd.
2. `/api/health` is now single-flight: probes that arrive while a `SELECT 1` is running share its result. A burst of probes costs one connection, and every answer still comes from a live query.

After both fixes, a fresh (cold) local server passed every URL. Lighthouse needed no fixes: product SVGs are about 1.3 KB and served unoptimized with fixed width and height, the font is self-hosted by `next/font`, and colour contrast was checked in step 1.1.

### Production latency: the tail comes from the client network, not the server

The exit-gate URL `/products` passed all three production runs (p95 416, 409 and 358 ms). The product page and the health check failed on some runs:

- **Run 1** (first traffic after the deploy): product page p95 1356 ms, health p95 852 ms.
- **Run 2:** 5 product-page requests failed after about 20 s each.
- **Run 3:** every URL passed (product page 278 ms, health 215 ms).

Vercel's own records for the same 30 minutes show the server was fast:

| Route              | Invocations | Server time p50 / p95 / max | Cold starts  | Errors |
| ------------------ | ----------- | --------------------------- | ------------ | ------ |
| `/api/health`      | 163         | 15 / 56 / 646 ms            | 4 (≤ 355 ms) | 0      |
| `/products/[slug]` | 156         | 31 / 48 / 427 ms            | 0            | 0      |
| `/products`        | 171         | 51 / 127 / 1042 ms          | 2 (≤ 409 ms) | 0      |

- Vercel logged **every** product-page request it received as HTTP 200, with no timeouts. The 5 run-2 failures never reached it. Their ~20 s duration matches Windows' TCP connect retries (3 + 6 + 12 s), which points to packet loss on the home connection.
- Run 1's tail combines a few cold starts on a brand-new deployment with the TLS handshake each of autocannon's 5 fresh connections pays from India. That handshake also explains why even the static `/` has p95 184 ms against p50 54 ms.
- To measure server latency without the home network, the benchmark should run from a machine in or near Singapore. That's planned for the Phase 6 hardening.

## Phase 1 exit gate

| Gate item                                                        | Status         | Evidence                                                                                                                    |
| ---------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `lint`, `typecheck`, `build`: 0 errors; CI green on GitHub       | PASS           | Local runs above; GitHub Actions run 50122243652 (commit `63089e5`) succeeded: npm ci, lint, typecheck, unit tests, build   |
| Unit tests pass, including the negative validation cases         | PASS           | 81/81, including 15 negative product-schema cases that each fail on the expected field                                      |
| Integration tests pass against the test DB                       | PASS           | 10/10 against `brewbazaar_test`; the guard refuses any other database                                                       |
| E2E passes locally and against the live URL                      | PASS           | 9/9 locally and 9/9 with `PLAYWRIGHT_BASE_URL=https://brewbazaar.vercel.app`                                                |
| Seed is idempotent, < 15 s per run                               | PASS           | `bench:seed`: 6.8 s / 5.8 s, identical data                                                                                 |
| Production `/products` p95 < 600 ms                              | PASS           | 416, 409 and 358 ms over three runs                                                                                         |
| Lighthouse `/products`: Performance ≥ 85, Accessibility ≥ 90     | PASS           | Production median run: 97 / 100 (local 99 / 100)                                                                            |
| Live URL opens in an incognito window with 30 products showing   | PASS           | Cookie-less `curl` → 200 with 30 cards; Playwright (a fresh, incognito-like browser context) sees 30 cards on the live site |
| `docs/phase-1-report.md` committed with real numbers             | PASS           | This file                                                                                                                   |
| Session logs exported to `logs/`, checked for secrets, committed | PENDING (user) | The user exports with `/export`                                                                                             |
| `.env` is not in git                                             | PASS           | `git ls-files \| grep .env` lists only `.env.example`; a scan of tracked files found no connection strings or passwords     |
