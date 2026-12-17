# Phase 1 report: foundation, data model, seed, read-only catalogue, deploy

Measured on 2026-12-17.

- **Local:** Windows 11 laptop in India, `next build` + `next start` (production mode), talking to Neon Postgres 18 in Singapore (`aws-ap-southeast-1`) over the internet, about 65 ms round trip.
- **Production:** Vercel (functions in `sin1`, Singapore) + the same Neon region. Filled in after deployment (step 1.7).

## Results

| Check                         | Command                                                           | Threshold                                       | Local result                                                  | Production result  | Pass/fail    |
| ----------------------------- | ----------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------- | ------------------ | ------------ |
| Lint                          | `npm run lint`                                                    | 0 errors                                        | 0 errors                                                      | (CI)               | PASS (local) |
| Typecheck                     | `npm run typecheck`                                               | 0 errors                                        | 0 errors                                                      | (CI)               | PASS (local) |
| Unit tests                    | `npm test`                                                        | all pass                                        | 81/81                                                         | (CI)               | PASS (local) |
| Integration tests             | `npm run test:integration`                                        | all pass                                        | 10/10 against `brewbazaar_test`                               | n/a (local only)   | PASS         |
| Build without a database      | `DATABASE_URL=postgresql://ci:ci@localhost:5432/ci npm run build` | builds, no DB access                            | builds; no Prisma or connection lines in the log              | (CI)               | PASS (local) |
| E2E                           | `npm run test:e2e`                                                | all pass                                        | 9/9                                                           | pending            | PASS (local) |
| Seed idempotent               | `npm run bench:seed`                                              | identical data after both runs; each run ≤ 15 s | 6.8 s and 5.8 s; identical counts and price/stock fingerprint | n/a (test DB only) | PASS         |
| Latency `/`                   | `npm run bench:latency -- <base>/ … --p95 600`                    | p95 < 600 ms                                    | p50 8 / p95 13 / p99 17 ms                                    | pending            | PASS (local) |
| Latency `/products`           | same run                                                          | p95 < 600 ms                                    | p50 103 / p95 150 / p99 167 ms                                | pending            | PASS (local) |
| Latency `/products/assam-ctc` | same run                                                          | p95 < 600 ms                                    | p50 70 / p95 78 / p99 90 ms                                   | pending            | PASS (local) |
| Latency `/api/health`         | same run                                                          | p95 < 600 ms                                    | p50 64 / p95 67 / p99 67 ms                                   | pending            | PASS (local) |
| Lighthouse `/`                | `npm run bench:lighthouse`                                        | performance ≥ 85, accessibility ≥ 90            | performance 98, accessibility 100                             | pending            | PASS (local) |
| Lighthouse `/products`        | same run                                                          | performance ≥ 85, accessibility ≥ 90            | performance 99, accessibility 100                             | pending            | PASS (local) |

Lighthouse detail (median run, local): `/` had LCP 0.8 s, CLS 0, TBT 160 ms. `/products` had LCP 0.9 s, CLS 0, TBT 100 ms. Best practices and SEO were 100 on both.

## How the benchmarks run

- **Latency** (`scripts/bench-latency.ts`, autocannon): 3 sequential warm-up requests per URL (excluded), then 50 requests with 5 concurrent connections. The script reports p50/p95/p99 from every response time, plus non-2xx and error counts. It fails if any p95 is over the threshold or any request fails.
- **Lighthouse** (`scripts/bench-lighthouse.ts` + `lighthouserc.json`): mobile form factor with Lighthouse's default throttling, 3 runs per URL, asserted on the median run. Without `LHCI_URL` it builds and starts a local production server.
- **Seed** (`scripts/check-seed-idempotent.ts`): refuses to run unless connected to `brewbazaar_test`. It runs the default (create-only) seed twice and compares counts plus a hash of every pack's price and stock. Timings are wall time, including Prisma CLI start-up.

## Findings and fixes

The first local latency run **failed** on `/products/assam-ctc` (p95 626 ms). `/api/health` scraped under at 575 ms, then failed at 625 ms on a later cold run.

- **Cause:** cold database connections. Each new TLS + Postgres connection from India to Singapore costs about 450 ms. With 5 concurrent connections, the pools had to open about 4 new connections during the measured requests. The product page paid this twice, because the proxy and the page each have their own Prisma client.
- **Proof:** re-running the identical benchmark on the now-warm server gave p95 166 ms (product page) and 139 ms (health).

**Fixes** (the thresholds and the benchmark itself were not changed):

1. `src/proxy.ts` remembers _positive_ slug lookups for 30 s, so busy product pages don't need a database round trip each. The page itself was already served from `"use cache"`. Unknown slugs are never cached, so new products are never wrongly 404'd.
2. `/api/health` is now single-flight: probes that arrive while a `SELECT 1` is running share its result. A burst of probes costs one connection, and every answer still comes from a live query.

After both fixes, a fresh (cold) server passed every URL, with results in the table above.

Lighthouse needed no fixes. Product SVGs are about 1.3 KB and served unoptimized with fixed width and height, the font is self-hosted by `next/font`, and colour contrast was checked in step 1.1.

## Phase 1 exit gate

To be completed after production verification (step 1.7).
