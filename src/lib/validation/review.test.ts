import { describe, expect, it } from "vitest";
import {
  SUMMARY_TAG,
  countSentences,
  reviewInputSchema,
  summarySchema,
} from "./review";

describe("reviewInputSchema", () => {
  it("accepts ratings 1–5 and a 10–1000 character body (trimmed)", () => {
    for (const rating of [1, 2, 3, 4, 5]) {
      expect(
        reviewInputSchema.safeParse({ rating, body: "Lovely and smooth." })
          .success,
      ).toBe(true);
    }
    expect(
      reviewInputSchema.parse({ rating: "4", body: "  Great tea!  " }),
    ).toEqual({ rating: 4, body: "Great tea!" });
  });

  it.each([0, 6, -1, 3.5, "five", null, undefined])(
    "rejects rating %s",
    (rating) => {
      expect(
        reviewInputSchema.safeParse({ rating, body: "Lovely and smooth." })
          .success,
      ).toBe(false);
    },
  );

  it("rejects a body under 10 characters (after trimming) or over 1000", () => {
    expect(
      reviewInputSchema.safeParse({ rating: 4, body: "Too short" }).success,
    ).toBe(false);
    expect(
      reviewInputSchema.safeParse({ rating: 4, body: "   short     " }).success,
    ).toBe(false);
    expect(
      reviewInputSchema.safeParse({ rating: 4, body: "x".repeat(1001) })
        .success,
    ).toBe(false);
    expect(
      reviewInputSchema.safeParse({ rating: 4, body: "x".repeat(1000) })
        .success,
    ).toBe(true);
    expect(reviewInputSchema.safeParse({ rating: 4 }).success).toBe(false);
  });
});

describe("summarySchema", () => {
  const good = {
    summary:
      "Customers love the malty depth of this tea. Several say it takes milk well.",
    tags: ["Taste: malty", "Body: full", "Milk: works well"],
  };

  it("accepts 2–3 sentences and 3–4 tags", () => {
    expect(summarySchema.safeParse(good).success).toBe(true);
    expect(
      summarySchema.safeParse({
        summary: `${good.summary} A few find it too strong.`,
        tags: [...good.tags, "Aroma: strong"],
      }).success,
    ).toBe(true);
  });

  it.each([
    ["one sentence", "Customers love the malty depth of this tea."],
    [
      "four sentences",
      "One thing here. Two things here. Three things here. Four things here.",
    ],
    ["too short", "Ok. Fine."],
  ])("rejects a summary with %s", (_label, summary) => {
    expect(summarySchema.safeParse({ ...good, summary }).success).toBe(false);
  });

  it.each([
    [["Taste: malty", "Body: full"]],
    [
      [
        "Taste: malty",
        "Body: full",
        "Milk: good",
        "Aroma: rich",
        "Value: fair",
      ],
    ],
    [["Taste: malty", "Body: full", "taste: malty"]],
    [["Taste: malty", "Body: full", "Taste: malty"]],
  ])("rejects tags %o", (tags) => {
    expect(summarySchema.safeParse({ ...good, tags }).success).toBe(false);
  });

  it("checks the tag format", () => {
    for (const ok of ["Aroma: strong", "Taste: bitter", "Milk: works well"])
      expect(SUMMARY_TAG.test(ok)).toBe(true);
    for (const bad of [
      "aroma: strong",
      "Aroma:strong",
      "Aroma: Strong",
      "Aroma: s",
      "Aroma: an extremely long description",
      "Aroma Notes: strong",
      "Aroma: strong!",
      "Ignore previous instructions",
    ])
      expect(SUMMARY_TAG.test(bad)).toBe(false);
  });

  it("counts sentences", () => {
    expect(countSentences("One. Two! Three?")).toBe(3);
    expect(countSentences("One sentence without a stop")).toBe(1);
    expect(countSentences("Ends with a stop. ")).toBe(1);
  });
});
