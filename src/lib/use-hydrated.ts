"use client";

import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * False in the server HTML and until React has hydrated, then true. Forms handled by JavaScript
 * keep their submit button disabled until then: a click before hydration would otherwise make
 * the browser submit the form natively, putting fields (a password, a card number, a review)
 * into the URL.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}
