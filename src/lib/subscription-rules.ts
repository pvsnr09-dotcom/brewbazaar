/** Subscription constants shared with client components (no Zod, so client bundles stay small). */
export const MAX_SUBSCRIPTION_QUANTITY = 10;

/** "Skipped: out of stock" is what /account shows when a month couldn't be ordered. */
export const SKIPPED_OUT_OF_STOCK = "Skipped: out of stock";
export const ORDER_PLACED = "Order placed";
export const SKIPPED_PRICE_CHECK = "Skipped: price check";
