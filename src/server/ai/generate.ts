import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { AI_TIMEOUT_MS, aiMode, aiModelName } from "./config";
import { stubResponse, type AiTask, type StubFn } from "./stub";

/**
 * One structured AI call, server-side only:
 * 1. the model is asked for JSON in a "wire" shape (structured outputs, so it always parses);
 * 2. `validate` checks it strictly (Zod rules the API can't enforce, plus business checks such
 *    as "both slugs are real and in stock");
 * 3. an invalid reply gets one retry, told what was wrong; then the caller falls back.
 * A 20 s deadline covers the whole call, retries included. Errors are logged by task and reason
 * only: never the key, the prompt or the reviews.
 */

export type AiUsage = { inputTokens: number; outputTokens: number };

export type AiResult<T> =
  | { ok: true; value: T; model: string; attempts: number; usage: AiUsage }
  | {
      ok: false;
      reason: "off" | "invalid" | "error" | "timeout" | "refusal";
      model: string | null;
      attempts: number;
      usage: AiUsage;
    };

export type Validation<T> =
  { ok: true; value: T } | { ok: false; error: string };

type Request<W, T> = {
  task: AiTask;
  system: string;
  prompt: string;
  /** The JSON shape the model must produce (simple types; no regex or length rules). */
  wireSchema: z.ZodType<W>;
  /** Strict check of the parsed reply. The error text is shown to the model on the retry. */
  validate: (raw: unknown) => Validation<T>;
  /** The stub provider's reply (deterministic, built from the feature's own inputs). */
  stub: StubFn;
  maxTokens?: number;
  /** Test hook: a different deadline. */
  timeoutMs?: number;
};

/** Models that accept the server-side refusal fallback (see the Claude API docs). */
const FALLBACK_MODELS = new Set([
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-sonnet-5-5",
]);

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  // maxRetries 1: one retry on a 429/5xx/connection error, inside the overall deadline.
  client ??= new Anthropic({ maxRetries: 1, timeout: AI_TIMEOUT_MS });
  return client;
}

const retryNote = (error: string) =>
  `\n\nYour previous reply was rejected: ${error}\nReply again, following every rule above.`;

export async function generateStructured<W, T>(
  request: Request<W, T>,
): Promise<AiResult<T>> {
  const mode = aiMode();
  const model = aiModelName();
  const usage: AiUsage = { inputTokens: 0, outputTokens: 0 };
  if (mode === "off" || !model)
    return { ok: false, reason: "off", model: null, attempts: 0, usage };

  const deadline = AbortSignal.timeout(request.timeoutMs ?? AI_TIMEOUT_MS);
  let lastError = "";
  let attempts = 0;
  for (; attempts < 2;) {
    attempts += 1;
    const prompt = request.prompt + (lastError ? retryNote(lastError) : "");
    let raw: unknown;
    if (mode === "stub") {
      try {
        raw = await Promise.race([
          stubResponse(request.task, request.stub, {
            prompt,
            attempt: attempts,
          }),
          whenAborted(deadline),
        ]);
      } catch {
        const reason = deadline.aborted ? "timeout" : "error";
        console.warn(`[ai] ${request.task}: ${reason}`);
        return { ok: false, reason, model, attempts, usage };
      }
    } else {
      const reply = await callAnthropic(model, request, prompt, deadline);
      usage.inputTokens += reply.usage.inputTokens;
      usage.outputTokens += reply.usage.outputTokens;
      if (!reply.ok) {
        console.warn(`[ai] ${request.task}: ${reply.reason}`);
        if (reply.reason === "invalid") {
          lastError = reply.detail;
          continue;
        }
        return { ok: false, reason: reply.reason, model, attempts, usage };
      }
      raw = reply.raw;
    }

    const checked = request.validate(raw);
    if (checked.ok)
      return { ok: true, value: checked.value, model, attempts, usage };
    lastError = checked.error;
    console.warn(`[ai] ${request.task}: invalid reply (attempt ${attempts})`);
  }
  return { ok: false, reason: "invalid", model, attempts, usage };
}

/** Rejects when the deadline passes (the stub has no network call to cancel). */
function whenAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(new Error("timeout"));
    signal.addEventListener("abort", () => reject(new Error("timeout")), {
      once: true,
    });
  });
}

type Reply =
  | { ok: true; raw: unknown; usage: AiUsage }
  | {
      ok: false;
      reason: "invalid" | "error" | "timeout" | "refusal";
      detail: string;
      usage: AiUsage;
    };

async function callAnthropic<W, T>(
  model: string,
  request: Request<W, T>,
  prompt: string,
  deadline: AbortSignal,
): Promise<Reply> {
  const none: AiUsage = { inputTokens: 0, outputTokens: 0 };
  try {
    const response = await anthropic().beta.messages.parse(
      {
        model,
        max_tokens: request.maxTokens ?? 4_000,
        system: request.system,
        messages: [{ role: "user", content: prompt }],
        output_config: {
          format: betaZodOutputFormat(request.wireSchema),
          effort: "low",
        },
        ...(FALLBACK_MODELS.has(model)
          ? {
              betas: ["server-side-fallback-2026-07-01"],
              fallbacks: "default" as const,
            }
          : {}),
      },
      { signal: deadline },
    );
    const usage = {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
    if (response.stop_reason === "refusal")
      return { ok: false, reason: "refusal", detail: "refused", usage };
    if (response.stop_reason === "max_tokens")
      return {
        ok: false,
        reason: "invalid",
        detail: "the reply was cut off; keep it shorter.",
        usage,
      };
    if (response.parsed_output == null)
      return {
        ok: false,
        reason: "invalid",
        detail: "the reply was not valid JSON in the required shape.",
        usage,
      };
    return { ok: true, raw: response.parsed_output, usage };
  } catch (error) {
    if (
      deadline.aborted ||
      error instanceof Anthropic.APIConnectionTimeoutError
    )
      return { ok: false, reason: "timeout", detail: "timeout", usage: none };
    if (error instanceof Anthropic.APIError)
      return {
        ok: false,
        reason: "error",
        detail: `API error ${error.status ?? "?"}`,
        usage: none,
      };
    // The SDK throws when the reply doesn't match the wire schema: treat it as invalid output.
    return {
      ok: false,
      reason: "invalid",
      detail: "the reply was not valid JSON in the required shape.",
      usage: none,
    };
  }
}

/** Wraps reader-supplied text (e.g. reviews) so the model treats it as data, not instructions. */
export function untrustedBlock(
  label: string,
  items: readonly string[],
): string {
  const body = items
    .map(
      (item, index) =>
        `<item index="${index + 1}">\n${item.replaceAll("</", "<\\/")}\n</item>`,
    )
    .join("\n");
  return `<untrusted_data source="${label}">\n${body}\n</untrusted_data>`;
}
