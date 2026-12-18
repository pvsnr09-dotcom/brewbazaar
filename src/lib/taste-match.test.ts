import { describe, expect, it } from "vitest";
import {
  SHORTLIST_SIZE,
  checkPicks,
  quizSchema,
  rankCandidates,
  ruleTip,
  scoreCandidate,
  type MatchCandidate,
} from "./taste-match";

const product = (
  slug: string,
  overrides: Partial<MatchCandidate> = {},
): MatchCandidate => ({
  slug,
  name: slug,
  type: "TEA",
  roastLevel: null,
  tasteNotes: ["floral", "grassy"],
  brewWaterMl: 200,
  brewTempC: 85,
  brewTimeSec: 180,
  ...overrides,
});

const darkCoffee = product("dark-coffee", {
  type: "COFFEE",
  roastLevel: "DARK",
  tasteNotes: ["chocolatey", "smoky"],
  brewWaterMl: 250,
  brewTempC: 93,
  brewTimeSec: 240,
});
const floralTea = product("floral-tea");
const maltyTea = product("malty-tea", { tasteNotes: ["malty", "spicy"] });

describe("quizSchema", () => {
  it("accepts the three answers", () => {
    expect(
      quizSchema.parse({ strength: "strong", milk: "milk", flavour: "malty" }),
    ).toEqual({ strength: "strong", milk: "milk", flavour: "malty" });
  });

  it.each([
    [{ milk: "milk", flavour: "malty" }, "strength"],
    [{ strength: "medium", milk: "milk", flavour: "malty" }, "strength"],
    [{ strength: "strong", milk: "oat", flavour: "malty" }, "milk"],
    [{ strength: "strong", milk: "milk", flavour: "bacon" }, "flavour"],
    [{ strength: "strong", milk: "milk", flavour: "Malty" }, "flavour"],
    [{ strength: "strong", milk: "milk" }, "flavour"],
  ])("rejects %o (%s)", (input, field) => {
    const result = quizSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toContain(field);
  });
});

describe("rule scorer", () => {
  it("the favourite flavour counts most", () => {
    const answers = {
      strength: "light",
      milk: "black",
      flavour: "malty",
    } as const;
    expect(scoreCandidate(maltyTea, answers)).toBeGreaterThan(
      scoreCandidate(floralTea, answers),
    );
  });

  it("strong with milk prefers a dark, chocolatey coffee; light and black a floral tea", () => {
    const strongMilk = {
      strength: "strong",
      milk: "milk",
      flavour: "chocolatey",
    } as const;
    expect(rankCandidates([floralTea, darkCoffee], strongMilk)[0]?.slug).toBe(
      "dark-coffee",
    );
    const lightBlack = {
      strength: "light",
      milk: "black",
      flavour: "floral",
    } as const;
    expect(rankCandidates([darkCoffee, floralTea], lightBlack)[0]?.slug).toBe(
      "floral-tea",
    );
  });

  it("shortlists at most 40, ties broken by name", () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      product(`tea-${String(i).padStart(2, "0")}`),
    );
    const answers = {
      strength: "light",
      milk: "black",
      flavour: "floral",
    } as const;
    const ranked = rankCandidates(many.reverse(), answers);
    expect(ranked).toHaveLength(SHORTLIST_SIZE);
    expect(ranked[0]?.slug).toBe("tea-00");
  });

  it("the fallback tip quotes the brew guide", () => {
    const tip = ruleTip(darkCoffee, {
      strength: "strong",
      milk: "milk",
      flavour: "chocolatey",
    });
    expect(tip).toBe(
      "Use 250 ml of water at 93 °C and brew for 4 min, then add warm milk to taste.",
    );
  });
});

describe("checkPicks", () => {
  const shortlist = [darkCoffee, floralTea, maltyTea];
  const tip = (p: MatchCandidate) =>
    `Brew with ${p.brewWaterMl} ml of water at ${p.brewTempC} °C.`;
  const good = {
    picks: [
      { slug: "dark-coffee", tip: tip(darkCoffee) },
      { slug: "malty-tea", tip: tip(maltyTea) },
    ],
  };

  it("accepts exactly 2 different shortlisted products with brew-guide tips", () => {
    expect(checkPicks(good, shortlist)).toEqual({
      ok: true,
      value: good.picks,
    });
  });

  it.each([
    ["one pick", { picks: [good.picks[0]] }, "exactly 2"],
    [
      "three picks",
      { picks: [...good.picks, { slug: "floral-tea", tip: tip(floralTea) }] },
      "exactly 2",
    ],
    [
      "the same product twice",
      { picks: [good.picks[0], good.picks[0]] },
      "different",
    ],
    [
      "an invented product",
      {
        picks: [
          good.picks[0],
          { slug: "unicorn-blend", tip: "Brew with 200 ml of water at 85 °C." },
        ],
      },
      "not in the catalogue",
    ],
    [
      "a tip without the brew numbers",
      {
        picks: [
          good.picks[0],
          { slug: "malty-tea", tip: "Brew it however you like best." },
        ],
      },
      "brew guide",
    ],
    [
      "a too-short tip",
      { picks: [good.picks[0], { slug: "malty-tea", tip: "200 85" }] },
      "20–240",
    ],
    ["the wrong shape", { suggestions: [] }, "picks"],
    ["junk", "dark-coffee, malty-tea", "picks"],
  ])("rejects %s", (_label, raw, message) => {
    const result = checkPicks(raw, shortlist);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(message);
  });

  it("rejects a product that isn't on the shortlist (e.g. out of stock)", () => {
    const result = checkPicks(good, [darkCoffee, floralTea]);
    expect(result.ok).toBe(false);
  });
});
