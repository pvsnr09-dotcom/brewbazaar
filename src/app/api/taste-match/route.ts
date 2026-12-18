import type { NextRequest } from "next/server";
import { quizSchema } from "@/lib/taste-match";
import { clientIp, isCrossSite, json, readJson } from "@/server/auth/http";
import {
  LIMITS,
  checkLimits,
  rateLimitKey,
  recordAttempt,
} from "@/server/auth/rate-limit";
import { matchTaste } from "@/server/taste-match";

/**
 * POST /api/taste-match { strength, milk, flavour } → 200 { source: "ai" | "rules",
 * suggestions: [2 products with a brewing tip] }. Open to everyone, limited to 10 per hour per IP
 * (each may call the AI model). 400 invalid_input · 403 forbidden · 429 rate_limited.
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const parsed = quizSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "form");
      fieldErrors[field] ??= issue.message;
    }
    return json({ error: "invalid_input", fieldErrors }, 400);
  }

  const key = rateLimitKey("taste-match", "ip", clientIp(request));
  const limit = LIMITS.tasteMatchPerIp;
  const { waitSec } = await checkLimits([{ key, limit }]);
  if (waitSec > 0) {
    return json(
      {
        error: "rate_limited",
        message: `You've used the taste match a lot this hour. Try again in ${Math.ceil(waitSec / 60)} min, or browse all products.`,
      },
      429,
      { "Retry-After": String(waitSec) },
    );
  }
  await recordAttempt(key, limit);

  const result = await matchTaste(parsed.data);
  return json({ source: result.source, suggestions: result.suggestions });
}
