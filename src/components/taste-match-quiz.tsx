"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { TypeBadge } from "@/components/type-badge";
import { readErrorMessage } from "@/lib/cart-events";
import { formatPrice } from "@/lib/money";
import { FLAVOUR_LABELS } from "@/lib/taste-match";
import { TASTE_NOTES } from "@/lib/taste-notes";
import { useHydrated } from "@/lib/use-hydrated";

type Suggestion = {
  slug: string;
  name: string;
  type: "TEA" | "COFFEE";
  imageUrl: string;
  fromPricePaise: number;
  tip: string;
};

type Result = { source: "ai" | "rules"; suggestions: Suggestion[] };

function readResult(body: unknown): Result | null {
  if (!body || typeof body !== "object") return null;
  const { source, suggestions } = body as Record<string, unknown>;
  if ((source !== "ai" && source !== "rules") || !Array.isArray(suggestions))
    return null;
  const valid = suggestions.filter(
    (s): s is Suggestion =>
      !!s &&
      typeof s === "object" &&
      typeof (s as Suggestion).slug === "string" &&
      typeof (s as Suggestion).name === "string" &&
      typeof (s as Suggestion).tip === "string" &&
      typeof (s as Suggestion).imageUrl === "string" &&
      typeof (s as Suggestion).fromPricePaise === "number" &&
      ((s as Suggestion).type === "TEA" || (s as Suggestion).type === "COFFEE"),
  );
  return { source, suggestions: valid };
}

const PILL =
  "inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-white/70 px-4 text-sm has-checked:border-brown has-checked:bg-brown has-checked:text-cream has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brown";

function Question({
  name,
  legend,
  options,
  error,
}: {
  name: string;
  legend: string;
  options: { value: string; label: string }[];
  error?: string;
}) {
  return (
    <fieldset
      aria-describedby={error ? `${name}-error` : undefined}
      data-testid={`quiz-${name}`}
    >
      <legend className="font-display text-lg font-semibold">{legend}</legend>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className={PILL}>
            <input
              type="radio"
              name={name}
              value={option.value}
              className="sr-only"
              data-testid={`quiz-${name}-${option.value}`}
            />
            {option.label}
          </label>
        ))}
      </div>
      {error && (
        <p
          id={`${name}-error`}
          className="mt-2 text-sm text-coffee"
          data-testid={`quiz-${name}-error`}
        >
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** The 3-question quiz and its 2 suggestions. The server validates the answers again. */
export function TasteMatchQuiz() {
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);

  async function submit(form: HTMLFormElement) {
    setBusy(true);
    setErrors({});
    setAlert(null);
    const data = Object.fromEntries(new FormData(form));
    try {
      const response = await fetch("/api/taste-match", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      const body: unknown = await response.json().catch(() => null);
      const parsed = response.ok ? readResult(body) : null;
      if (parsed && parsed.suggestions.length > 0) {
        setResult(parsed);
        requestAnimationFrame(() => resultsHeading.current?.focus());
      } else if (response.status === 400 && body && typeof body === "object") {
        const fieldErrors = (body as { fieldErrors?: unknown }).fieldErrors;
        const next: Record<string, string> = {};
        if (fieldErrors && typeof fieldErrors === "object")
          for (const [key, value] of Object.entries(fieldErrors))
            if (typeof value === "string") next[key] = value;
        setErrors(next);
        setAlert("Answer all three questions.");
      } else {
        setAlert(
          readErrorMessage(body, "Couldn't find a match right now. Try again."),
        );
      }
    } catch {
      setAlert("Couldn't reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-10">
      <form
        method="post"
        noValidate
        data-testid="taste-match-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
        className="space-y-8"
      >
        <Question
          name="strength"
          legend="1. Do you like it strong or light?"
          options={[
            { value: "strong", label: "Strong" },
            { value: "light", label: "Light" },
          ]}
          error={errors.strength}
        />
        <Question
          name="milk"
          legend="2. With milk or black?"
          options={[
            { value: "milk", label: "With milk" },
            { value: "black", label: "Black" },
          ]}
          error={errors.milk}
        />
        <Question
          name="flavour"
          legend="3. Your favourite flavour?"
          options={TASTE_NOTES.map((note) => ({
            value: note,
            label: FLAVOUR_LABELS[note],
          }))}
          error={errors.flavour}
        />
        {alert && (
          <p
            role="alert"
            className="rounded-xl border border-coffee/40 bg-coffee/10 p-4 text-sm"
            data-testid="taste-match-error"
          >
            {alert}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !hydrated}
          data-testid="taste-match-submit"
          className="min-h-11 rounded-full bg-brown px-6 py-3 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown disabled:opacity-60"
        >
          {busy ? "Finding your match…" : "Find my match"}
        </button>
      </form>

      {result && (
        <section
          aria-labelledby="matches-heading"
          data-testid="taste-match-results"
        >
          <h2
            id="matches-heading"
            ref={resultsHeading}
            tabIndex={-1}
            className="font-display text-2xl font-semibold focus:outline-none"
          >
            Your 2 matches
          </h2>
          <p
            className="mt-1 text-sm text-brown-muted"
            data-testid="taste-match-source"
          >
            {result.source === "ai"
              ? "Suggested by AI from your answers (AI-generated tips; check the product page for details)."
              : "Suggested by our flavour matcher."}
          </p>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {result.suggestions.map((suggestion) => (
              <li
                key={suggestion.slug}
                data-testid="taste-match-suggestion"
                data-slug={suggestion.slug}
                className="flex flex-col rounded-2xl border border-line bg-white/60 p-4"
              >
                <Image
                  src={suggestion.imageUrl}
                  alt=""
                  width={400}
                  height={300}
                  unoptimized
                  className="h-auto w-full rounded-xl border border-line"
                />
                <div className="mt-3 flex items-center gap-2">
                  <TypeBadge type={suggestion.type} />
                  <span className="text-sm text-brown-muted">
                    from {formatPrice(suggestion.fromPricePaise)}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-lg font-semibold">
                  <Link
                    href={`/products/${suggestion.slug}`}
                    className="underline-offset-4 hover:underline"
                    data-testid="taste-match-link"
                  >
                    {suggestion.name}
                  </Link>
                </h3>
                <p
                  className="mt-2 text-sm leading-relaxed"
                  data-testid="taste-match-tip"
                >
                  <span className="font-semibold">Brewing tip: </span>
                  {suggestion.tip}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
