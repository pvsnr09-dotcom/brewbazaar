"use client";

import { useHydrated } from "@/lib/use-hydrated";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { readErrorMessage } from "@/lib/cart-events";
import { REVIEW_BODY_MAX, REVIEW_BODY_MIN } from "@/lib/validation/review";

type FieldErrors = { rating?: string; body?: string };

function readFieldErrors(body: unknown): FieldErrors {
  if (body && typeof body === "object" && "fieldErrors" in body) {
    const { fieldErrors } = body;
    if (fieldErrors && typeof fieldErrors === "object") {
      const errors = fieldErrors as Record<string, unknown>;
      return {
        rating: typeof errors.rating === "string" ? errors.rating : undefined,
        body: typeof errors.body === "string" ? errors.body : undefined,
      };
    }
  }
  return {};
}

const STAR_LABELS = ["1 star", "2 stars", "3 stars", "4 stars", "5 stars"];

/** A buyer's review: 1–5 stars and 10–1000 characters. Editing replaces their earlier one. */
export function ReviewForm({
  slug,
  initial,
}: {
  slug: string;
  initial: { rating: number; body: string } | null;
}) {
  const router = useRouter();
  const [rating, setRating] = useState<number | null>(initial?.rating ?? null);
  const [text, setText] = useState(initial?.body ?? "");
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  async function submit() {
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      const response = await fetch(
        `/api/products/${encodeURIComponent(slug)}/reviews`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ rating, body: text }),
        },
      );
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) {
        setMessage({
          ok: true,
          text: initial
            ? "Your review is updated."
            : "Thanks! Your review is saved.",
        });
        router.refresh();
      } else if (response.status === 400) {
        setErrors(readFieldErrors(body));
        setMessage({ ok: false, text: "Check the highlighted fields." });
      } else {
        setMessage({
          ok: false,
          text: readErrorMessage(body, "Couldn't save your review. Try again."),
        });
      }
    } catch {
      setMessage({ ok: false, text: "Couldn't reach the server. Try again." });
    }
    setBusy(false);
  }

  return (
    <form
      method="post"
      noValidate
      data-testid="review-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="space-y-4 rounded-2xl border border-line bg-white/60 p-5"
    >
      <h3 className="font-display text-lg font-semibold">
        {initial ? "Edit your review" : "Write a review"}
      </h3>
      <fieldset
        aria-describedby={errors.rating ? "review-rating-error" : undefined}
      >
        <legend className="text-sm font-medium">Your rating</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {STAR_LABELS.map((label, index) => {
            const value = index + 1;
            return (
              <label
                key={value}
                data-testid={`review-star-${value}`}
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-full border border-line px-3 text-sm has-checked:border-brown has-checked:bg-brown has-checked:text-cream has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brown"
              >
                <input
                  type="radio"
                  name="rating"
                  value={value}
                  checked={rating === value}
                  onChange={() => setRating(value)}
                  className="sr-only"
                  data-testid={`review-rating-${value}`}
                />
                <span aria-hidden="true">{"★".repeat(value)}</span>
                <span className="sr-only">{label}</span>
              </label>
            );
          })}
        </div>
        {errors.rating && (
          <p
            id="review-rating-error"
            className="mt-1 text-sm text-coffee"
            data-testid="review-rating-error"
          >
            {errors.rating}
          </p>
        )}
      </fieldset>
      <div>
        <label htmlFor="review-body" className="block text-sm font-medium">
          Your review
        </label>
        <textarea
          id="review-body"
          name="body"
          rows={4}
          maxLength={REVIEW_BODY_MAX}
          value={text}
          // Read-only until hydrated: text typed before React takes over would be merged with
          // the prefilled review when it hydrates.
          readOnly={!hydrated}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={`review-body-hint${errors.body ? " review-body-error" : ""}`}
          data-testid="review-body"
          className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-brown focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown aria-invalid:border-coffee"
        />
        <p id="review-body-hint" className="mt-1 text-xs text-brown-muted">
          {REVIEW_BODY_MIN}–{REVIEW_BODY_MAX} characters. Other customers will
          see your first name.
        </p>
        {errors.body && (
          <p
            id="review-body-error"
            className="mt-1 text-sm text-coffee"
            data-testid="review-body-error"
          >
            {errors.body}
          </p>
        )}
      </div>
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          data-testid={message.ok ? "review-saved" : "review-error"}
          className={message.ok ? "text-sm text-brown" : "text-sm text-coffee"}
        >
          {message.text}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || !hydrated}
        data-testid="review-submit"
        className="min-h-11 rounded-full bg-brown px-6 py-2 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown disabled:opacity-60"
      >
        {busy ? "Saving…" : initial ? "Update review" : "Post review"}
      </button>
    </form>
  );
}
