/**
 * The stub provider (AI_PROVIDER=stub). Each feature passes a deterministic default reply built
 * from its own inputs; integration tests can replace it per task (bad output, a failure, a reply
 * that obeys a prompt injection…) with setAiStub. No network calls.
 */
export type AiTask = "review-summary" | "taste-match" | "price-check";

export type StubInput = { prompt: string; attempt: number };
export type StubFn = (input: StubInput) => unknown;

const overrides = new Map<AiTask, StubFn>();

/** Tests only: replace (or with null, restore) the stub reply for one task. */
export function setAiStub(task: AiTask, fn: StubFn | null): void {
  if (fn) overrides.set(task, fn);
  else overrides.delete(task);
}

/** AI_STUB_DELAY_MS (stub only, 0–15000): makes the stub as slow as a real model, so benchmarks
 *  can show that pages don't wait for AI work. */
function stubDelayMs(): number {
  const ms = Number(process.env.AI_STUB_DELAY_MS ?? 0);
  return Number.isInteger(ms) && ms > 0 ? Math.min(ms, 15_000) : 0;
}

export async function stubResponse(
  task: AiTask,
  fallback: StubFn,
  input: StubInput,
): Promise<unknown> {
  const delay = stubDelayMs();
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  const fn = overrides.get(task) ?? fallback;
  return await fn(input); // a throwing stub stands in for an API error
}
