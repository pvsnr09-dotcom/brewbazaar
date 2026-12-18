/**
 * Secret scan and redaction for logs/ (the Claude Code session transcripts).
 *
 *   npm run logs:secrets -- scan     counts per file and type; exits 1 if anything is found
 *   npm run logs:secrets -- redact   replaces every match with [REDACTED-<type>], then scans
 *
 * Covers logs/raw/*.jsonl and logs/*.md. Never prints a match: only file names, types and counts.
 *
 * What counts as a secret:
 * - every value in .env (database URLs, AUTH_SECRET, CRON_SECRET, admin email and password, API
 *   keys), matched literally (the values are read here and never written anywhere);
 * - patterns: Postgres URLs with credentials, Neon passwords (npg_…), Anthropic keys (sk-ant-…),
 *   GitHub tokens, JWTs, Bearer tokens, secret=value assignments, bb_session cookie values,
 *   one-time sign-in codes;
 * - personal data: email addresses (except the test domains example.com / example.test and
 *   noreply addresses) and account / organisation ids in the transcript metadata.
 *
 * JSONL files are redacted value by value (parse → clean every string → serialise), so every line
 * stays valid JSON; the script checks that after writing.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RAW_DIR = join("logs", "raw");
const MD_DIR = "logs";
const NOT_REDACTED = "(?!\\[REDACTED)";

type Rule = { type: string; pattern: RegExp; group?: number };

function envSecrets(): Rule[] {
  let text = "";
  try {
    text = readFileSync(".env", "utf8");
  } catch {
    return [];
  }
  const rules: Rule[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/.exec(line);
    if (!match) continue;
    const [, key, value] = match;
    if (!value || value.length < 6) continue;
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    rules.push({
      type: `env-${key!.toLowerCase().replace(/_/g, "-")}`,
      pattern: new RegExp(escaped, "g"),
    });
  }
  // Longest first, so a URL is redacted whole before a shorter value inside it.
  return rules.sort(
    (a, b) => b.pattern.source.length - a.pattern.source.length,
  );
}

const PATTERNS: Rule[] = [
  {
    type: "postgres-url",
    pattern: /postgres(?:ql)?:\/\/[^\s:@"'\\/]+:[^\s@"'\\]+@[^\s"'\\]+/g,
  },
  { type: "neon-password", pattern: /npg_[A-Za-z0-9]{8,}/g },
  { type: "anthropic-key", pattern: /sk-ant-[A-Za-z0-9_-]{8,}/g },
  { type: "github-token", pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}/g },
  {
    type: "jwt",
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  },
  {
    type: "bearer-token",
    pattern: new RegExp(
      `(Bearer\\s+)${NOT_REDACTED}([A-Za-z0-9._~+/=-]{20,})`,
      "g",
    ),
    group: 2,
  },
  {
    type: "secret-assignment",
    pattern: new RegExp(
      `((?:AUTH_SECRET|CRON_SECRET|ADMIN_PASSWORD|ANTHROPIC_API_KEY|password)\\s*[=:]\\s*\\\\?["'])${NOT_REDACTED}([^\\s"'\\\\,;)}]{8,})`,
      "g",
    ),
    group: 2,
  },
  {
    type: "bb-session",
    pattern: new RegExp(
      `(bb_session=)${NOT_REDACTED}([A-Za-z0-9._~%+/=-]{16,})`,
      "g",
    ),
    group: 2,
  },
  {
    type: "one-time-code",
    pattern:
      /(\b(?:code|Code|CODE)\b[^A-Za-z0-9\n]{1,20})([A-Z0-9]{4}-[A-Z0-9]{4})\b/g,
    group: 2,
  },
  {
    type: "email",
    pattern:
      /[A-Za-z0-9._%+-]+@(?!example\.com\b|example\.test\b|users\.noreply\.github\.com\b|anthropic\.com\b)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g,
  },
];

const ACCOUNT_KEYS = new Set(["accountUuid", "organizationUuid", "account"]);

type Counts = Map<string, number>;

function redactString(text: string, rules: Rule[], counts: Counts): string {
  let result = text;
  for (const rule of rules) {
    result = result.replace(rule.pattern, (...args: unknown[]) => {
      const match = String(args[0]);
      counts.set(rule.type, (counts.get(rule.type) ?? 0) + 1);
      if (rule.group === undefined) return `[REDACTED-${rule.type}]`;
      const prefix = String(args[1] ?? "");
      return `${prefix}[REDACTED-${rule.type}]${match.slice(prefix.length + String(args[rule.group] ?? "").length)}`;
    });
  }
  return result;
}

function redactValue(
  value: unknown,
  rules: Rule[],
  counts: Counts,
  key?: string,
): unknown {
  if (typeof value === "string") {
    if (key && ACCOUNT_KEYS.has(key) && !value.startsWith("[REDACTED")) {
      counts.set("account-id", (counts.get("account-id") ?? 0) + 1);
      return "[REDACTED-account-id]";
    }
    return redactString(value, rules, counts);
  }
  if (Array.isArray(value))
    return value.map((item) => redactValue(item, rules, counts));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        redactValue(v, rules, counts, k),
      ]),
    );
  return value;
}

function processFile(path: string, rules: Rule[], write: boolean): Counts {
  const counts: Counts = new Map();
  const text = readFileSync(path, "utf8");
  let output: string;
  if (path.endsWith(".jsonl")) {
    output = text
      .split("\n")
      .map((line) =>
        line.trim()
          ? JSON.stringify(redactValue(JSON.parse(line), rules, counts))
          : line,
      )
      .join("\n");
  } else {
    output = redactString(text, rules, counts);
  }
  if (write && counts.size > 0) {
    writeFileSync(path, output, "utf8");
    if (path.endsWith(".jsonl")) {
      const bad = output
        .split("\n")
        .filter((line) => line.trim())
        .filter((line) => {
          try {
            JSON.parse(line);
            return false;
          } catch {
            return true;
          }
        }).length;
      if (bad > 0)
        throw new Error(`${path}: ${bad} line(s) no longer parse as JSON`);
    }
  }
  return counts;
}

function files(): string[] {
  const raw = readdirSync(RAW_DIR)
    .filter((name) => name.endsWith(".jsonl"))
    .map((name) => join(RAW_DIR, name));
  const md = readdirSync(MD_DIR)
    .filter((name) => name.endsWith(".md") && name !== "README.md")
    .map((name) => join(MD_DIR, name));
  return [...raw, ...md];
}

function report(label: string, results: [string, Counts][]): number {
  let total = 0;
  console.log(label);
  for (const [path, counts] of results) {
    const n = [...counts.values()].reduce((a, b) => a + b, 0);
    total += n;
    const detail = [...counts]
      .map(([type, count]) => `${type} ${count}`)
      .join(", ");
    console.log(`  ${path}: ${n}${n ? ` (${detail})` : ""}`);
  }
  console.log(`  total: ${total}`);
  return total;
}

function main() {
  const mode = process.argv[2];
  if (mode !== "scan" && mode !== "redact")
    throw new Error("Usage: npm run logs:secrets -- scan|redact");
  const rules = [...envSecrets(), ...PATTERNS];
  if (mode === "redact")
    report(
      "Redacted:",
      files().map((path) => [path, processFile(path, rules, true)]),
    );
  const left = report(
    "Scan:",
    files().map((path) => [path, processFile(path, rules, false)]),
  );
  if (left > 0) process.exitCode = 1;
}

main();
