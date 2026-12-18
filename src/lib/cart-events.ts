/**
 * Tells the header's cart badge to refresh after the cart changed (add, update, remove,
 * checkout). Browser-only: call it from client components after a successful request.
 */
export const CART_CHANGED_EVENT = "brewbazaar:cart-changed";

export function notifyCartChanged(): void {
  window.dispatchEvent(new Event(CART_CHANGED_EVENT));
}

/** Reads `{ count }` from the /api/cart/count response; anything else counts as 0. */
export function readCartCount(body: unknown): number {
  if (body && typeof body === "object" && "count" in body) {
    const { count } = body;
    if (typeof count === "number" && Number.isInteger(count) && count >= 0)
      return count;
  }
  return 0;
}

/** The `message` of an API error body, or a fallback. */
export function readErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "message" in body) {
    const { message } = body;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return fallback;
}
