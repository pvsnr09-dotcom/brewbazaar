/**
 * Which AI provider the server uses, from the environment (names only; values never logged):
 * - AI_PROVIDER=stub → the deterministic stub (tests, local E2E). Never calls the network.
 * - AI_PROVIDER=off  → AI disabled; features fall back (no summary, rule-based taste match).
 * - otherwise → Anthropic when both ANTHROPIC_API_KEY and AI_MODEL are set, else "off".
 * Only server code imports this; nothing here is ever sent to the browser.
 */
export type AiMode = "anthropic" | "stub" | "off";

type Env = Record<string, string | undefined>;

export function aiMode(env: Env = process.env): AiMode {
  const chosen = env.AI_PROVIDER?.trim().toLowerCase();
  if (chosen === "stub") return "stub";
  if (chosen === "off") return "off";
  const hasKey = Boolean(env.ANTHROPIC_API_KEY?.trim());
  const hasModel = Boolean(env.AI_MODEL?.trim());
  return hasKey && hasModel ? "anthropic" : "off";
}

/** The model name recorded with generated content ("stub" for the stub). */
export function aiModelName(env: Env = process.env): string | null {
  const mode = aiMode(env);
  if (mode === "stub") return "stub";
  if (mode === "anthropic") return env.AI_MODEL!.trim();
  return null;
}

/** One deadline for a whole AI call, retries included. */
export const AI_TIMEOUT_MS = 20_000;
