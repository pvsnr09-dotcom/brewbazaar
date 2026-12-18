import { db } from "@/lib/db";
import { lowestPricePaise } from "@/lib/variants";
import {
  checkPicks,
  picksWireSchema,
  rankCandidates,
  ruleTip,
  type MatchCandidate,
  type Pick,
  type QuizAnswers,
} from "@/lib/taste-match";
import { generateStructured, type AiUsage } from "@/server/ai/generate";

/**
 * AI taste match (Phase 7d). The rule scorer shortlists up to 40 active, in-stock products; the
 * model picks exactly 2 of them with a brewing tip built from their brew guides. Its reply is
 * checked (real, shortlisted, in stock, tips quote the brew numbers) and retried once; if it
 * still fails, or AI is off, the rule-based top 2 are shown, labelled as such.
 */

export type MatchSuggestion = {
  slug: string;
  name: string;
  type: "TEA" | "COFFEE";
  imageUrl: string;
  fromPricePaise: number;
  tip: string;
};

export type MatchResult = {
  source: "ai" | "rules";
  suggestions: MatchSuggestion[];
  /** For scripts/ai-gates.ts; never sent to the browser. */
  meta: {
    attempts: number;
    usage: AiUsage;
    /** Why the AI answer wasn't used (null when it was). */
    aiReason: string | null;
  };
};

const IN_STOCK = {
  isActive: true,
  variants: { some: { stock: { gt: 0 } } },
} as const;

async function loadCandidates(): Promise<MatchCandidate[]> {
  const rows = await db.product.findMany({
    where: IN_STOCK,
    select: {
      slug: true,
      name: true,
      type: true,
      roastLevel: true,
      tasteNotes: true,
      brewWaterMl: true,
      brewTempC: true,
      brewTimeSec: true,
    },
  });
  return rows.map((row) => ({ ...row, tasteNotes: [...row.tasteNotes] }));
}

const SYSTEM = `You are the tea and coffee guide of BrewBazaar, an Indian online shop.
A customer answered three questions. Recommend exactly 2 different products from the catalogue list you are given, the ones that best fit their answers.

Rules:
- Use only "slug" values that appear in the catalogue list, copied exactly. Never invent products.
- For each pick write one brewing tip of 1–2 short sentences (20–240 characters). The tip must use that product's own brew guide numbers from the list: its water in ml and its temperature in °C (and its brewing time), and say how to adapt it to the customer's answers (for example with milk).
- Reply only with JSON: {"picks":[{"slug":"...","tip":"..."},{"slug":"...","tip":"..."}]}.`;

function prompt(answers: QuizAnswers, shortlist: MatchCandidate[]): string {
  const catalogue = shortlist.map((product) => ({
    slug: product.slug,
    name: product.name,
    type: product.type.toLowerCase(),
    roast: product.roastLevel?.toLowerCase().replace("_", "-") ?? null,
    notes: product.tasteNotes,
    water_ml: product.brewWaterMl,
    temp_c: product.brewTempC,
    time_sec: product.brewTimeSec,
  }));
  return [
    "Customer answers:",
    `- Strength: ${answers.strength}`,
    `- Drinks it: ${answers.milk === "milk" ? "with milk" : "black"}`,
    `- Favourite flavour: ${answers.flavour}`,
    "",
    "Catalogue list (all in stock):",
    JSON.stringify(catalogue),
  ].join("\n");
}

/** The suggestions as shown on the page, read fresh: a pick that went out of stock is dropped. */
async function present(picks: Pick[]): Promise<MatchSuggestion[] | null> {
  const rows = await db.product.findMany({
    where: { ...IN_STOCK, slug: { in: picks.map((pick) => pick.slug) } },
    select: {
      slug: true,
      name: true,
      type: true,
      imageUrl: true,
      variants: { select: { sizeGrams: true, pricePaise: true, stock: true } },
    },
  });
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  const suggestions: MatchSuggestion[] = [];
  for (const pick of picks) {
    const row = bySlug.get(pick.slug);
    if (!row) return null;
    suggestions.push({
      slug: row.slug,
      name: row.name,
      type: row.type,
      imageUrl: row.imageUrl,
      fromPricePaise: lowestPricePaise(row.variants),
      tip: pick.tip,
    });
  }
  return suggestions;
}

export async function matchTaste(answers: QuizAnswers): Promise<MatchResult> {
  const shortlist = rankCandidates(await loadCandidates(), answers);
  const rulePicks = (list: MatchCandidate[]): Pick[] =>
    list.slice(0, 2).map((product) => ({
      slug: product.slug,
      tip: ruleTip(product, answers),
    }));

  const ai = await generateStructured({
    task: "taste-match",
    system: SYSTEM,
    prompt: prompt(answers, shortlist),
    wireSchema: picksWireSchema,
    validate: (raw) => checkPicks(raw, shortlist),
    stub: () => ({ picks: rulePicks(shortlist) }),
    maxTokens: 2_000,
  });
  const meta: MatchResult["meta"] = {
    attempts: ai.attempts,
    usage: ai.usage,
    aiReason: ai.ok ? null : ai.reason,
  };

  if (ai.ok) {
    const shown = await present(ai.value);
    if (shown) return { source: "ai", suggestions: shown, meta };
    meta.aiReason = "stock_changed";
  }

  // Fallback: the rule-based top 2, re-ranked on fresh stock if something sold out meanwhile.
  const shown = await present(rulePicks(shortlist));
  if (shown) return { source: "rules", suggestions: shown, meta };
  const fresh = rankCandidates(await loadCandidates(), answers);
  return {
    source: "rules",
    suggestions: (await present(rulePicks(fresh))) ?? [],
    meta,
  };
}
