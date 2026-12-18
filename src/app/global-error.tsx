"use client";

import Link from "next/link";
import "./globals.css";

/**
 * Last-resort boundary for errors in the root layout itself. It replaces the whole document, so
 * it brings its own <html>, <body> and styles. No error message or stack is ever shown.
 */
export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="en-IN">
      <body className="flex min-h-screen items-center justify-center bg-cream font-sans text-brown">
        <title>Something went wrong | BrewBazaar</title>
        <main
          role="alert"
          data-testid="global-error"
          className="mx-auto max-w-xl px-4 py-20 text-center"
        >
          <p className="font-display text-2xl font-semibold">BrewBazaar</p>
          <h1 className="mt-6 font-display text-3xl font-semibold">
            Something went wrong
          </h1>
          <p className="mt-3 text-brown-muted">
            We couldn&apos;t load the shop just now. Please try again in a
            moment.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => retry()}
              className="inline-flex min-h-11 items-center rounded-full bg-brown px-6 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
            >
              Try again
            </button>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-full border border-brown px-6 font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
            >
              Go to the home page
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
