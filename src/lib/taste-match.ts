import { z } from "zod";
import { formatBrewTime } from "@/lib/brew";
import { TASTE_NOTES, type TasteNote } from "@/lib/taste-notes";

/** The three quiz questions (PLAN.md 7d). */
export const STRENGTHS = ["strong", "light"] as const;
export const MILK = ["milk", "black"] as const;

export const quizSchema = z.object({
  strength: z.enum(STRENGTHS, { error: "Choose strong or light." }),
  milk: z.enum(MILK, { error: "Choose with milk or black." }),
  flavour: z.enum(TASTE_NOTES, { error: "Choose a favourite flavour." }),
});

export type QuizAnswers = z.output<typeof quizSchema>;

/** A product the matcher may suggest: active, with at least one pack in stock. */
export type MatchCandidate = {
  slug: string;
  name: string;
  type: "TEA" | "COFFEE";
  roastLevel: "LIGHT" | "MEDIUM" | "MEDIUM_DARK" | "DARK" | null;
  tasteNotes: string[];
  brewWaterMl: number;
  brewTempC: number;
  brewTimeSec: number;
};

/** How many top-scoring products the model chooses from. */
export const SHORTLIST_SIZE = 40;

const BOLD_NOTES = new Set<string>([
  "malty",
  "smoky",
  "spicy",
  "earthy",
  "woody",
]);
const DELICATE_NOTES = new Set<string>([
  "floral",
  "grassy",
  "citrus",
  "fruity",
  "honey",
  "minty",
]);
const WITH_MILK_NOTES = new Set<string>([
  "malty",
  "chocolatey",
  "caramel",
  "nutty",
  "spicy",
]);
const BLACK_NOTES = new Set<string>([
  "floral",
  "fruity",
  "citrus",
  "berry",
  "grassy",
  "honey",
]);

function countIn(notes: string[], set: Set<string>, cap: number): number {
  return Math.min(cap, notes.filter((note) => set.has(note)).length);
}

/**
 * Rule score for one product: the favourite flavour counts most, then strength and milk.
 * Deterministic and explainable; used for the shortlist and as the fallback.
 */
export function scoreCandidate(
  product: MatchCandidate,
  answers: QuizAnswers,
): number {
  const notes = product.tasteNotes;
  const roast = product.roastLevel;
  let score = notes.includes(answers.flavour) ? 6 : 0;

  if (answers.strength === "strong") {
    if (product.type === "COFFEE") score += 1;
    if (roast === "DARK" || roast === "MEDIUM_DARK") score += 2;
    if (roast === "LIGHT") score -= 1;
    score += countIn(notes, BOLD_NOTES, 2);
  } else {
    if (product.type === "TEA") score += 1;
    if (roast === "LIGHT") score += 2;
    if (roast === "DARK") score -= 2;
    score += countIn(notes, DELICATE_NOTES, 2);
  }

  if (answers.milk === "milk") {
    score += countIn(notes, WITH_MILK_NOTES, 2);
    if (roast === "DARK" || roast === "MEDIUM_DARK") score += 1;
  } else {
    score += countIn(notes, BLACK_NOTES, 2);
    if (roast === "LIGHT") score += 1;
  }
  return score;
}

/** Candidates sorted best first (ties by name), at most `limit`. */
export function rankCandidates(
  candidates: MatchCandidate[],
  answers: QuizAnswers,
  limit = SHORTLIST_SIZE,
): MatchCandidate[] {
  return candidates
    .map((product) => ({ product, score: scoreCandidate(product, answers) }))
    .sort(
      (a, b) =>
        b.score - a.score || a.product.name.localeCompare(b.product.name),
    )
    .slice(0, limit)
    .map(({ product }) => product);
}

/** A brewing tip made only from the product's brew guide (the fallback's tip). */
export function ruleTip(product: MatchCandidate, answers: QuizAnswers): string {
  const base = `Use ${product.brewWaterMl} ml of water at ${product.brewTempC} °C and brew for ${formatBrewTime(product.brewTimeSec)}`;
  if (answers.milk === "milk") return `${base}, then add warm milk to taste.`;
  return `${base}; drink it black to taste every note.`;
}

/** The JSON shape the model must produce. */
export const picksWireSchema = z.object({
  picks: z.array(z.object({ slug: z.string(), tip: z.string() })),
});

export type Pick = { slug: string; tip: string };

/**
 * Strict check of the model's picks against the shortlist: exactly 2, different, each a
 * shortlisted (so active and in-stock) slug, each tip 20–240 characters that quotes the product's
 * own water amount and temperature from its brew guide.
 */
export function checkPicks(
  raw: unknown,
  shortlist: MatchCandidate[],
): { ok: true; value: Pick[] } | { ok: false; error: string } {
  const parsed = picksWireSchema.safeParse(raw);
  if (!parsed.success)
    return { ok: false, error: "Reply with {picks:[{slug,tip}]}." };
  const picks = parsed.data.picks.map((pick) => ({
    slug: pick.slug.trim(),
    tip: pick.tip.trim(),
  }));
  if (picks.length !== 2) return { ok: false, error: "Give exactly 2 picks." };
  if (picks[0]!.slug === picks[1]!.slug)
    return { ok: false, error: "The 2 picks must be different products." };
  const bySlug = new Map(shortlist.map((product) => [product.slug, product]));
  for (const pick of picks) {
    const product = bySlug.get(pick.slug);
    if (!product)
      return {
        ok: false,
        error: `"${pick.slug.slice(0, 60)}" is not in the catalogue list. Use only slugs from the list.`,
      };
    if (pick.tip.length < 20 || pick.tip.length > 240)
      return { ok: false, error: "Each tip must be 20–240 characters." };
    if (
      !pick.tip.includes(String(product.brewWaterMl)) ||
      !pick.tip.includes(String(product.brewTempC))
    )
      return {
        ok: false,
        error: `The tip for ${product.slug} must use its brew guide: ${product.brewWaterMl} ml and ${product.brewTempC} °C.`,
      };
  }
  return { ok: true, value: picks };
}

export const FLAVOUR_LABELS: Record<TasteNote, string> = Object.fromEntries(
  TASTE_NOTES.map((note) => [note, note[0]!.toUpperCase() + note.slice(1)]),
) as Record<TasteNote, string>;
