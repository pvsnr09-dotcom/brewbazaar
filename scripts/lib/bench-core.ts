import autocannon from "autocannon";
import { percentile, type BenchOptions } from "./bench-args";

export type BenchRow = {
  url: string;
  method: string;
  requests: number;
  "p50 ms": number;
  "p95 ms": number;
  "p99 ms": number;
  non2xx: number;
  errors: number;
  result: "PASS" | "FAIL";
};

function headersFor(options: BenchOptions): Record<string, string> {
  const headers: Record<string, string> = { "user-agent": "brewbazaar-bench" };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  return headers;
}

async function warmUp(url: string, options: BenchOptions) {
  for (let i = 0; i < 3; i++) {
    const response = await fetch(url, {
      method: options.method,
      headers: headersFor(options),
      body: options.body,
      redirect: "manual",
    });
    await response.arrayBuffer();
  }
}

async function measure(url: string, options: BenchOptions) {
  const latencies: number[] = [];
  // The callback form returns the event emitter, so each response time can be recorded.
  const result = await new Promise<autocannon.Result>((resolve, reject) => {
    const instance = autocannon(
      {
        url,
        method: options.method,
        body: options.body,
        headers: headersFor(options),
        amount: options.requests,
        connections: options.concurrency,
        timeout: 30,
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

/** Per URL: 3 warm-up requests (excluded), then `requests` requests at `concurrency`. */
export async function runLatency(
  options: BenchOptions,
): Promise<{ rows: BenchRow[]; failed: boolean }> {
  const rows: BenchRow[] = [];
  let failed = false;
  for (const url of options.urls) {
    await warmUp(url, options);
    const r = await measure(url, options);
    const ok =
      r.non2xx === 0 &&
      r.errors === 0 &&
      r.count === options.requests &&
      (!options.p95 || r.p95 <= options.p95);
    failed ||= !ok;
    rows.push({
      url,
      method: options.method,
      requests: r.count,
      "p50 ms": Math.round(r.p50),
      "p95 ms": Math.round(r.p95),
      "p99 ms": Math.round(r.p99),
      non2xx: r.non2xx,
      errors: r.errors,
      result: ok ? "PASS" : "FAIL",
    });
  }
  return { rows, failed };
}

export function describeRun(options: BenchOptions): string {
  return (
    `Latency: ${options.method}, ${options.requests} requests per URL, concurrency ${options.concurrency}, ` +
    `3 warm-up requests excluded` +
    (options.p95 ? `, p95 threshold ${options.p95} ms` : "")
  );
}
