import Link from "next/link";
import { ReviewForm } from "@/components/review-form";
import { StarRating } from "@/components/star-rating";
import { loginPathFor } from "@/lib/auth-paths";
import type { ProductReviews } from "@/server/reviews";
import { getCurrentUser } from "@/server/auth/current-user";
import { getReviewEligibility } from "@/server/reviews";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const reviewsLabel = (n: number) => `${n} ${n === 1 ? "review" : "reviews"}`;

/** Average, count, the AI "Customers say" box and the reviews, newest first. Cached content. */
export function ReviewsSection({
  data,
  form,
}: {
  data: ProductReviews;
  form: React.ReactNode;
}) {
  const { count, average, reviews, summary } = data;
  return (
    <section
      aria-labelledby="reviews-heading"
      data-testid="reviews"
      className="mt-10 space-y-6"
    >
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <h2
          id="reviews-heading"
          className="font-display text-2xl font-semibold"
        >
          Reviews
        </h2>
        {average !== null ? (
          <p className="flex items-center gap-2" data-testid="rating-summary">
            <StarRating value={average} testId="rating-stars" />
            <span className="font-semibold" data-testid="rating-average">
              {average.toFixed(1)}
            </span>
            <span className="text-brown-muted" data-testid="rating-count">
              {reviewsLabel(count)}
            </span>
          </p>
        ) : (
          <p className="text-brown-muted" data-testid="rating-count">
            No reviews yet
          </p>
        )}
      </div>

      {summary && (
        <aside
          aria-labelledby="customers-say-heading"
          data-testid="review-summary"
          className="rounded-2xl border border-line bg-cream-deep/60 p-5"
        >
          <h3
            id="customers-say-heading"
            className="font-display text-lg font-semibold"
          >
            Customers say
          </h3>
          <p className="mt-2 leading-relaxed" data-testid="review-summary-text">
            {summary.summary}
          </p>
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Summary tags">
            {summary.tags.map((tag) => (
              <li
                key={tag}
                data-testid="review-summary-tag"
                className="rounded-full border border-line bg-white px-3 py-1 text-sm"
              >
                {tag}
              </li>
            ))}
          </ul>
          <p
            className="mt-3 text-xs text-brown-muted"
            data-testid="review-summary-label"
          >
            AI-generated from customer reviews ·{" "}
            <span data-testid="review-summary-count">
              based on {reviewsLabel(summary.reviewCount)}
            </span>
            {summary.stale && " · newer reviews aren't included yet"}
          </p>
        </aside>
      )}

      {form}

      {reviews.length > 0 && (
        <ol className="space-y-4" aria-label="Customer reviews">
          {reviews.map((review) => (
            <li
              key={review.id}
              data-testid="review"
              className="rounded-2xl border border-line bg-white/60 p-5"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <StarRating value={review.rating} size="sm" />
                <span className="font-semibold" data-testid="review-author">
                  {review.author}
                </span>
                <span className="text-xs text-brown-muted">
                  Verified buyer ·{" "}
                  <time dateTime={review.createdAt.toISOString()}>
                    {dateFormat.format(review.createdAt)}
                  </time>
                </span>
              </div>
              <p
                className="mt-2 leading-relaxed whitespace-pre-line"
                data-testid="review-body-text"
              >
                {review.body}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** The form for buyers, a note for everyone else. Reads the session, so it sits in Suspense. */
export async function ReviewFormSlot({ slug }: { slug: string }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <p className="text-sm" data-testid="review-login">
        <Link
          href={loginPathFor(`/products/${slug}`)}
          className="font-semibold underline underline-offset-4"
        >
          Log in
        </Link>{" "}
        to review this product. Only customers who bought it can review.
      </p>
    );
  }
  const eligibility = await getReviewEligibility(user.id, slug);
  if (!eligibility) return null;
  if (eligibility.status === "not_buyer") {
    return (
      <p className="text-sm text-brown-muted" data-testid="review-not-buyer">
        Only customers who bought this can review.
      </p>
    );
  }
  return <ReviewForm slug={slug} initial={eligibility.own} />;
}
