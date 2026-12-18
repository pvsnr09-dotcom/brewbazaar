/**
 * Lighthouse CI on "/", "/products" and a product page: mobile, 3 runs each, settings and thresholds in
 * lighthouserc.json (performance >= 0.85, accessibility >= 0.90, median run).
 *
 * Usage:
 *   LHCI_URL=https://<app>.vercel.app npm run bench:lighthouse   (deployed site)
 *   npm run bench:lighthouse                                      (builds, starts on :3000)
 *
 * Chrome: uses CHROME_PATH if set, else an installed Chrome, else Playwright's Chromium.
 */
import { execSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

// Phase 6 key pages: home, catalogue, one tea page and one coffee page.
const PATHS = [
  "/",
  "/products",
  "/products/darjeeling-first-flush",
  "/products/monsooned-malabar",
];
const LOCAL_BASE = "http://localhost:3000";

function chromePath(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const installed = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
  ].find((path) => existsSync(path));
  return installed ?? chromium.executablePath();
}

function lhci(args: string[], env: NodeJS.ProcessEnv): number {
  const result = spawnSync("npx", ["lhci", ...args], {
    stdio: "inherit",
    env,
    shell: true,
  });
  return result.status ?? 1;
}

function printSummary() {
  const manifestPath = join(".lighthouseci", "reports", "manifest.json");
  if (!existsSync(manifestPath)) return;
  type Entry = {
    url: string;
    isRepresentativeRun: boolean;
    summary: Record<string, number>;
  };
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Entry[];
  console.log("\nMedian (representative) run per URL:");
  console.table(
    manifest
      .filter((entry) => entry.isRepresentativeRun)
      .map((entry) => ({
        url: entry.url,
        performance: Math.round(entry.summary.performance! * 100),
        accessibility: Math.round(entry.summary.accessibility! * 100),
        "best-practices": Math.round(entry.summary["best-practices"]! * 100),
        seo: Math.round(entry.summary.seo! * 100),
      })),
  );
}

function main() {
  const base = (process.env.LHCI_URL ?? LOCAL_BASE).replace(/\/+$/, "");
  const urls = PATHS.map((path) => `--collect.url=${base}${path}`);
  const env: NodeJS.ProcessEnv = { ...process.env, CHROME_PATH: chromePath() };
  const collectArgs = ["collect", "--config=lighthouserc.json", ...urls];

  if (!process.env.LHCI_URL) {
    // Local runs serve from the TEST database (like local E2E), never from production.
    try {
      process.loadEnvFile(".env");
    } catch {
      // No .env file: rely on variables already set in the shell.
    }
    const testUrl = process.env.DATABASE_URL_TEST;
    if (!testUrl)
      throw new Error(
        "DATABASE_URL_TEST is not set; local Lighthouse runs use the test database.",
      );
    env.DATABASE_URL = testUrl;
    env.DIRECT_URL = testUrl;
    console.log(
      "LHCI_URL not set: building and starting a local production server on :3000 (test database)",
    );
    execSync("npm run build", { stdio: "inherit" });
    collectArgs.push(
      '--collect.startServerCommand="npm run start"',
      "--collect.startServerReadyPattern=Ready",
    );
  }

  rmSync(".lighthouseci", { recursive: true, force: true });
  console.log(
    `Lighthouse (mobile, 3 runs) on ${PATHS.map((p) => base + p).join(", ")}`,
  );
  if (lhci(collectArgs, env) !== 0) process.exit(1);
  const assertStatus = lhci(["assert", "--config=lighthouserc.json"], env);
  lhci(["upload", "--config=lighthouserc.json"], env);
  printSummary();
  process.exit(assertStatus);
}

main();
