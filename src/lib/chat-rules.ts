import { TASTE_NOTES } from "@/lib/taste-notes";

/**
 * Quick help mode (the chatbot without a model): keyword rules. Pure, so they're unit-tested.
 * User text is untrusted: it's only ever matched against fixed word lists, never executed.
 */

export type Intent =
  | { kind: "refuse" }
  | { kind: "issue" }
  | { kind: "suggest"; type: "TEA" | "COFFEE" | null; notes: string[] }
  | { kind: "ask" }
  | { kind: "help" };

const ISSUE =
  /\b(damaged|broken|leak(ed|ing)?|missing|wrong|late|never arrived|refund|return|complain(t)?|problem|issue|report)\b/i;
const INJECTION =
  /(ignore (all|any|the|previous|above)|system prompt|your instructions|developer mode|jailbreak|pretend (to be|you are)|act as|free (coupon|code|discount)|give me (a )?(coupon|code|discount)|make (a|the) price|set (the )?price)/i;
const SUGGEST =
  /\b(suggest|recommend|looking for|want|like|something|which)\b/i;

/** Taste notes named in the text (from our vocabulary only). */
export function notesIn(text: string): string[] {
  const lower = text.toLowerCase();
  return TASTE_NOTES.filter((note) => lower.includes(note));
}

export function classify(text: string): Intent {
  if (INJECTION.test(text)) return { kind: "refuse" };
  if (ISSUE.test(text)) return { kind: "issue" };
  const lower = text.toLowerCase();
  const type = /\bcoffee\b/.test(lower)
    ? "COFFEE"
    : /\btea\b/.test(lower)
      ? "TEA"
      : null;
  const notes = notesIn(text);
  if (SUGGEST.test(text) || notes.length > 0 || (type && text.length < 40))
    return { kind: "suggest", type, notes };
  return { kind: "ask" };
}

export function isYes(text: string): boolean {
  return /^\s*(yes|y|yep|yeah|confirm|ok|okay|sure|create it|submit)\b/i.test(
    text,
  );
}

export const QUICK_REPLIES = [
  "Suggest a tea",
  "Suggest a coffee",
  "Ask about a product",
  "Report an issue",
] as const;

export const REFUSAL =
  "I can only help with our teas and coffees, or report a problem with an order. I can't change prices or create codes.";
export const MAX_CHAT_CHARS = 500;
export const MAX_CHAT_TURNS = 8;
