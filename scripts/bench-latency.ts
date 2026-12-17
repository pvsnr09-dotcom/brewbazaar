/**
 * HTTP latency benchmark (autocannon).
 *
 * Usage: npm run bench:latency -- <url> [<url> ...] [--requests 50] [--concurrency 5] [--p95 600]
 *                                 [--method POST --body '{"json":"object"}']
 *
 * Per URL: 3 warm-up requests (excluded from the stats), then `requests` requests with
 * `concurrency` connections. Prints p50 / p95 / p99, non-2xx and error counts.
 * Exits 1 if any p95 exceeds --p95 (when given) or any request fails (non-2xx, error, timeout).
 * The request body is never printed.
 */
import { parseBenchArgs } from "./lib/bench-args";
import { describeRun, runLatency } from "./lib/bench-core";

async function main() {
  const options = parseBenchArgs(process.argv.slice(2));
  console.log(describeRun(options));
  const { rows, failed } = await runLatency(options);
  console.table(rows);
  if (failed) {
    console.error("FAIL: a p95 is over the threshold or a request failed.");
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
