/** Command-line options for the latency benchmarks (pure, unit-tested). */

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export type BenchOptions = {
  urls: string[];
  requests: number;
  concurrency: number;
  p95?: number;
  method: HttpMethod;
  /** JSON request body, already validated and re-serialised. */
  body?: string;
};

export function parseBenchArgs(argv: string[]): BenchOptions {
  const options: BenchOptions = {
    urls: [],
    requests: 50,
    concurrency: 5,
    method: "GET",
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const next = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      return value;
    };
    const positive = () => {
      const value = Number(next());
      if (!Number.isFinite(value) || value <= 0)
        throw new Error(`${arg} needs a positive number`);
      return value;
    };

    if (arg === "--requests") options.requests = Math.round(positive());
    else if (arg === "--concurrency")
      options.concurrency = Math.round(positive());
    else if (arg === "--p95") options.p95 = positive();
    else if (arg === "--method") {
      const method = next().toUpperCase();
      if (!(HTTP_METHODS as readonly string[]).includes(method)) {
        throw new Error(`--method must be one of ${HTTP_METHODS.join(", ")}`);
      }
      options.method = method as HttpMethod;
    } else if (arg === "--body") {
      const raw = next();
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error("--body must be valid JSON");
      }
      if (parsed === null || typeof parsed !== "object") {
        throw new Error("--body must be a JSON object or array");
      }
      options.body = JSON.stringify(parsed);
    } else if (arg.startsWith("--")) throw new Error(`Unknown option ${arg}`);
    else {
      let url: URL;
      try {
        url = new URL(arg);
      } catch {
        throw new Error(`Not a URL: ${arg}`);
      }
      if (url.protocol !== "http:" && url.protocol !== "https:")
        throw new Error(`Not an http(s) URL: ${arg}`);
      options.urls.push(arg);
    }
  }
  if (options.urls.length === 0) {
    throw new Error(
      "Give at least one URL, e.g. npm run bench:latency -- http://localhost:3000/products --p95 600",
    );
  }
  if (options.body !== undefined && options.method === "GET") {
    throw new Error("--body needs --method POST (or PUT/PATCH/DELETE)");
  }
  return options;
}

/** Nearest-rank percentile of an ascending-sorted list. */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return Number.NaN;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]!;
}
