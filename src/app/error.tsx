"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * Error boundary for every page under the root layout. Shows a friendly message only: in
 * production Next.js replaces server error messages with a generic one plus a digest, and this
 * component never renders the error's message or stack either way.
 */
export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest =
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string"
      ? error.digest
      : null;

  useEffect(() => {
    // The digest lets us match the server log entry; no message or stack is shown to the user.
    console.warn("Page error", digest ?? "(client)");
  }, [digest]);

  return (
    <section
      role="alert"
      data-testid="error-page"
      className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6"
    >
      <p className="text-sm font-semibold tracking-widest text-coffee uppercase">
        Something went wrong
      </p>
      <h1 className="mt-2 font-display text-3xl font-semibold">
        We couldn&apos;t load this page
      </h1>
      <p className="mt-3 text-brown-muted">
        It&apos;s not you, it&apos;s us. Try again in a moment. Nothing in your
        cart or orders was changed.
      </p>
      {digest && (
        <p className="mt-2 text-xs text-brown-muted">Reference: {digest}</p>
      )}
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex min-h-11 items-center rounded-full bg-brown px-6 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
        >
          Try again
        </button>
        <Link
          href="/products"
          className="inline-flex min-h-11 items-center rounded-full border border-brown px-6 font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
        >
          Browse teas &amp; coffees
        </Link>
      </div>
    </section>
  );
}
