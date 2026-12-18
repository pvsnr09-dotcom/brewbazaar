import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { POST as tasteMatchRoute } from "@/app/api/taste-match/route";
import { db } from "@/lib/db";
import { LIMITS, rateLimitKey, recordAttempt } from "@/server/auth/rate-limit";
import { setAiStub } from "@/server/ai/stub";
import { matchTaste } from "@/server/taste-match";
import { call, createTestProduct } from "./helpers";

/** 7d with the AI stub (AI_PROVIDER=stub in vitest.integration.config.mts). */

const stamp = randomUUID().slice(0, 8);
const PREFIX = `it-${stamp}-tm`;
const answers = { strength: "light", milk: "black", flavour: "minty" } as const;

let soldOut: { slug: string };
let hidden: { slug: string };
let inStock: { id: string; slug: string };
let second: { id: string; slug: string };

const ip = () =>
  `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const post = (body: unknown, headers: Record<string, string> = {}) =>
  call(tasteMatchRoute, "/api/taste-match", {
    method: "POST",
    body,
    headers: { "x-forwarded-for": ip(), ...headers },
  });

/** A model reply naming these slugs, with tips that quote the right brew numbers. */
async function picksFor(...slugs: string[]) {
  const rows = await db.product.findMany({
    where: { slug: { in: slugs } },
    select: { slug: true, brewWaterMl: true, brewTempC: true },
  });
  return {
    picks: slugs.map((slug) => {
      const row = rows.find((r) => r.slug === slug);
      return {
        slug,
        tip: `Steep in ${row?.brewWaterMl ?? 200} ml at ${row?.brewTempC ?? 85} °C, then enjoy.`,
      };
    }),
  };
}

async function activeInStock(slug: string): Promise<boolean> {
  const row = await db.product.findUnique({
    where: { slug },
    select: { isActive: true, variants: { select: { stock: true } } },
  });
  return !!row && row.isActive && row.variants.some((v) => v.stock > 0);
}

beforeAll(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const notes = { tasteNotes: ["minty", "grassy"] };
  soldOut = await createTestProduct(`${PREFIX}-soldout`, {
    ...notes,
    stock: { small: 0, large: 0 },
  });
  hidden = await createTestProduct(`${PREFIX}-hidden`, {
    ...notes,
    isActive: false,
  });
  inStock = await createTestProduct(`${PREFIX}-instock`, notes);
  second = await createTestProduct(`${PREFIX}-second`, notes);
});

afterEach(() => {
  setAiStub("taste-match", null);
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await db.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
});

describe("POST /api/taste-match", () => {
  it("returns exactly 2 different, real, active, in-stock products, each with a brew-guide tip", async () => {
    const res = await post(answers);
    expect(res.status).toBe(200);
    expect(res.json.source).toBe("ai");
    const suggestions = res.json.suggestions as {
      slug: string;
      name: string;
      tip: string;
      fromPricePaise: number;
    }[];
    expect(suggestions).toHaveLength(2);
    expect(new Set(suggestions.map((s) => s.slug)).size).toBe(2);
    for (const suggestion of suggestions) {
      expect(await activeInStock(suggestion.slug)).toBe(true);
      const row = await db.product.findUniqueOrThrow({
        where: { slug: suggestion.slug },
        select: { brewWaterMl: true, brewTempC: true, name: true },
      });
      expect(suggestion.name).toBe(row.name);
      expect(suggestion.tip).toContain(String(row.brewWaterMl));
      expect(suggestion.tip).toContain(String(row.brewTempC));
      expect(suggestion.fromPricePaise).toBeGreaterThan(0);
    }
    expect(res.json).not.toHaveProperty("meta");
  });

  it("a reply naming an unknown product is rejected, retried, then replaced by the labelled rule-based fallback", async () => {
    let calls = 0;
    setAiStub("taste-match", () => {
      calls += 1;
      return {
        picks: [
          {
            slug: "unicorn-blend",
            tip: "Steep in 200 ml at 85 °C, then enjoy.",
          },
          { slug: inStock.slug, tip: "Steep in 200 ml at 85 °C, then enjoy." },
        ],
      };
    });
    const res = await post(answers);
    expect(calls).toBe(2);
    expect(res.json.source).toBe("rules");
    const slugs = (res.json.suggestions as { slug: string }[]).map(
      (s) => s.slug,
    );
    expect(slugs).toHaveLength(2);
    expect(slugs).not.toContain("unicorn-blend");
    for (const slug of slugs) expect(await activeInStock(slug)).toBe(true);
  });

  it("an out-of-stock or hidden product is never suggested, even if the model names it", async () => {
    for (const bad of [soldOut.slug, hidden.slug]) {
      setAiStub("taste-match", async () => picksFor(bad, inStock.slug));
      const result = await matchTaste(answers);
      expect(result.source).toBe("rules");
      expect(result.meta.attempts).toBe(2);
      expect(result.suggestions.map((s) => s.slug)).not.toContain(bad);
    }
  });

  it("a wrong reply then a good one: the retry is used", async () => {
    const prompts: string[] = [];
    setAiStub("taste-match", async ({ prompt, attempt }) => {
      prompts.push(prompt);
      return attempt === 1
        ? { picks: [{ slug: inStock.slug, tip: "Lovely." }] }
        : picksFor(inStock.slug, second.slug);
    });
    const result = await matchTaste(answers);
    expect(result.source).toBe("ai");
    expect(result.meta.attempts).toBe(2);
    expect(prompts[1]).toContain("Give exactly 2 picks");
    expect(result.suggestions[0]?.slug).toBe(inStock.slug);
  });

  it("a pick that sells out while the model answers is dropped for the fallback", async () => {
    const racer = await createTestProduct(`${PREFIX}-racer`, {
      tasteNotes: ["minty", "citrus"],
    });
    setAiStub("taste-match", async () => {
      const reply = await picksFor(racer.slug, inStock.slug);
      await db.productVariant.updateMany({
        where: { productId: racer.id },
        data: { stock: 0 },
      });
      return reply;
    });
    const result = await matchTaste(answers);
    expect(result.source).toBe("rules");
    expect(result.suggestions.map((s) => s.slug)).not.toContain(racer.slug);
    expect(result.suggestions).toHaveLength(2);
  });

  it("with AI off the rule-based pair is returned", async () => {
    vi.stubEnv("AI_PROVIDER", "off");
    const res = await post(answers);
    expect(res.status).toBe(200);
    expect(res.json.source).toBe("rules");
    expect(res.json.suggestions).toHaveLength(2);
  });

  it.each([
    [{}],
    [{ strength: "strong", milk: "milk" }],
    [{ strength: "extra", milk: "milk", flavour: "malty" }],
    [{ strength: "strong", milk: "milk", flavour: "pizza" }],
  ])("bad answers %o → 400", async (body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(res.json.error).toBe("invalid_input");
  });

  it("rate limit: the 11th quiz in an hour from one IP → 429", async () => {
    const address = ip();
    const key = rateLimitKey("taste-match", "ip", address);
    for (let i = 0; i < LIMITS.tasteMatchPerIp.max; i += 1)
      await recordAttempt(key, LIMITS.tasteMatchPerIp);
    const res = await post(answers, { "x-forwarded-for": address });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    await db.rateLimit.deleteMany({ where: { key } });
  });

  it("a cross-site POST is refused", async () => {
    const res = await call(tasteMatchRoute, "/api/taste-match", {
      method: "POST",
      body: answers,
      origin: "https://evil.example",
    });
    expect(res.status).toBe(403);
  });
});
