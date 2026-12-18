import { z } from "zod";

import { REVIEW_BODY_MAX, REVIEW_BODY_MIN } from "@/lib/review-rules";

export { REVIEW_BODY_MAX, REVIEW_BODY_MIN } from "@/lib/review-rules";
/** A summary appears once a product has this many reviews. */
export const SUMMARY_MIN_REVIEWS = 3;

/** What a buyer submits (POST /api/products/[slug]/reviews). */
export const reviewInputSchema = z.object({
  rating: z.coerce
    .number({ error: "Choose a rating from 1 to 5 stars." })
    .int("Choose a rating from 1 to 5 stars.")
    .min(1, "Choose a rating from 1 to 5 stars.")
    .max(5, "Choose a rating from 1 to 5 stars."),
  body: z
    .string({ error: "Write your review." })
    .trim()
    .min(
      REVIEW_BODY_MIN,
      `Write at least ${REVIEW_BODY_MIN} characters about the product.`,
    )
    .max(
      REVIEW_BODY_MAX,
      `Keep your review under ${REVIEW_BODY_MAX} characters.`,
    ),
});

export type ReviewInput = z.output<typeof reviewInputSchema>;

/** Tags look like "Aroma: strong" or "Taste: bitter": a capitalised aspect, then lower case. */
export const SUMMARY_TAG = /^[A-Z][a-z]+: [a-z][a-z -]{1,20}$/;

/**
 * Sentences in a summary: runs of text ending in . ! or ? (the last one may lack the mark).
 * Abbreviations such as "e.g." would count extra, which only makes the check stricter.
 */
export function countSentences(text: string): number {
  return text
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter((part) => /[A-Za-z]/.test(part)).length;
}

/** The JSON shape the model is asked for (structured outputs enforce this much). */
export const summaryWireSchema = z.object({
  summary: z.string(),
  tags: z.array(z.string()),
});

/** The strict rules for a stored summary: 2–3 sentences and 3–4 distinct tags. */
export const summarySchema = z.object({
  summary: z
    .string()
    .trim()
    .min(20, "The summary is too short.")
    .max(600, "The summary must be under 600 characters.")
    .refine((text) => {
      const n = countSentences(text);
      return n >= 2 && n <= 3;
    }, "The summary must be 2 or 3 sentences."),
  tags: z
    .array(
      z
        .string()
        .trim()
        .regex(
          SUMMARY_TAG,
          'Each tag must look like "Aroma: strong": a capitalised aspect, a colon, then 2–21 lower-case letters.',
        ),
    )
    .min(3, "Give 3 or 4 tags.")
    .max(4, "Give 3 or 4 tags.")
    .refine(
      (tags) =>
        new Set(tags.map((tag) => tag.toLowerCase())).size === tags.length,
      "Tags must be different from each other.",
    ),
});

export type ReviewSummaryContent = z.output<typeof summarySchema>;
