/**
 * HTTP latency benchmark (autocannon).
 *
 * Usage: npm run bench:latency -- <url> [<url> ...] [--requests 50] [--concurrency 5] [--p95 600]
 *
 * Per URL: 3 warm-up requests (excluded from the stats), then `requests` requests with
 * `concurrency` connections. Prints p50 / p95 / p99, non-2xx and error counts.
 * Exits 1 if any p95 exceeds --p95 (when given) or any request fails (non-2xx, error, timeout).
 */
import autocannon from "autocannon";

type Options = {
  urls: string[];
  requests: number;
  concurrency: number;
  p95?: number;
};

function parseArgs(argv: string[]): Options {
  const options: Options = { urls: [], requests: 50, concurrency: 5 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const value = () => {
      const next = Number(argv[++i]);
      if (!Number.isFinite(next) || next <= 0)
        throw new Error(`${arg} needs a positive number`);
      return next;
    };
    if (arg === "--requests") options.requests = Math.round(value());
    else if (arg === "--concurrency") options.concurrency = Math.round(value());
    else if (arg === "--p95") options.p95 = value();
    else if (arg.startsWith("--")) throw new Error(`Unknown option ${arg}`);
    else options.urls.push(arg);
  }
  if (options.urls.length === 0) {
    throw new Error(
      "Give at least one URL, e.g. npm run bench:latency -- http://localhost:3000/products --p95 600",
    );
  }
  return options;
}

/** Nearest-rank percentile of an ascending-sorted list. */
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return Number.NaN;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]!;
}

async function warmUp(url: string) {
  for (let i = 0; i < 3; i++) {
    const response = await fetch(url, { redirect: "manual" });
    await response.arrayBuffer();
  }
}

async function measure(url: string, requests: number, concurrency: number) {
  const latencies: number[] = [];
  // The callback form returns the event emitter, so each response time can be recorded.
  const result = await new Promise<autocannon.Result>((resolve, reject) => {
    const instance = autocannon(
      {
        url,
        amount: requests,
        connections: concurrency,
        timeout: 30,
        headers: { "user-agent": "brewbazaar-bench" },
      },
      (error: unknown, finished: autocannon.Result) =>
        error
          ? reject(error instanceof Error ? error : new Error(String(error)))
          : resolve(finished),
    );
    instance.on("response", (_client, _statusCode, _bytes, responseTime) => {
      latencies.push(responseTime);
    });
  });
  latencies.sort((a, b) => a - b);
  return {
    count: latencies.length,
    p50: percentile(latencies, 50),
    p95: percentile(latencies, 95),
    p99: percentile(latencies, 99),
    non2xx: result.non2xx,
    errors: result.errors + result.timeouts,
  };
}

async function main() {
  const {
    urls,
    requests,
    concurrency,
    p95: threshold,
  } = parseArgs(process.argv.slice(2));
  console.log(
    `Latency: ${requests} requests per URL, concurrency ${concurrency}, 3 warm-up requests excluded` +
      (threshold ? `, p95 threshold ${threshold} ms` : ""),
  );
  const rows = [];
  let failed = false;
  for (const url of urls) {
    await warmUp(url);
    const r = await measure(url, requests, concurrency);
    const ok =
      r.non2xx === 0 &&
      r.errors === 0 &&
      r.count === requests &&
      (!threshold || r.p95 <= threshold);
    failed ||= !ok;
    rows.push({
      url,
      requests: r.count,
      "p50 ms": Math.round(r.p50),
      "p95 ms": Math.round(r.p95),
      "p99 ms": Math.round(r.p99),
      non2xx: r.non2xx,
      errors: r.errors,
      result: ok ? "PASS" : "FAIL",
    });
  }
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
