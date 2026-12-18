import type { Metadata } from "next";
import { TasteMatchQuiz } from "@/components/taste-match-quiz";

export const metadata: Metadata = {
  title: "Taste match",
  description:
    "Answer 3 questions and get 2 BrewBazaar teas or coffees, each with a brewing tip.",
};

/** Static shell; the quiz is a client island that calls POST /api/taste-match. */
export default function TasteMatchPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-semibold sm:text-4xl">
        Find your match
      </h1>
      <p className="mt-3 text-brown-muted">
        Three quick questions, two suggestions from our shelves, each with a
        brewing tip. Only products in stock are suggested.
      </p>
      <div className="mt-8">
        <TasteMatchQuiz />
      </div>
    </div>
  );
}
