import { after, type NextRequest } from "next/server";
import {
  reviewInputSchema,
  SUMMARY_MIN_REVIEWS,
} from "@/lib/validation/review";
import {
  isCrossSite,
  json,
  readJson,
  userFromRequest,
} from "@/server/auth/http";
import { expireProductCaches } from "@/server/catalog";
import { refreshReviewSummary, saveReview } from "@/server/reviews";

/**
 * POST /api/products/[slug]/reviews { rating, body } → 201 (new) or 200 (edited).
 * 400 invalid_input · 401 unauthenticated · 403 not_buyer / forbidden · 404 not_found.
 * The AI summary is regenerated after the response is sent (after()), so saving never waits
 * for the model.
 */
export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/products/[slug]/reviews">,
) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const user = await userFromRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const { slug } = await ctx.params;
  const parsed = reviewInputSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "form");
      fieldErrors[field] ??= issue.message;
    }
    return json({ error: "invalid_input", fieldErrors }, 400);
  }

  const result = await saveReview(user.id, slug, parsed.data);
  if (!result.ok) {
    if (result.error === "not_buyer")
      return json(
        {
          error: "not_buyer",
          message: "Only customers who bought this can review it.",
        },
        403,
      );
    return json({ error: "not_found" }, 404);
  }

  expireProductCaches([slug]);
  if (result.reviewCount >= SUMMARY_MIN_REVIEWS) {
    after(async () => {
      try {
        await refreshReviewSummary(result.productId);
        expireProductCaches([slug]);
      } catch {
        console.warn("[reviews] summary refresh failed");
      }
    });
  }

  return json(
    { ok: true, created: result.created, reviewCount: result.reviewCount },
    result.created ? 201 : 200,
  );
}
