/** "3 min", "2 min 30 s", "45 s". */
export function formatBrewTime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** A pack counts as "low" at this many left or fewer. */
export const LOW_STOCK_THRESHOLD = 5;

export type StockState = { tone: "in" | "low" | "out"; label: string };

export function stockState(stock: number): StockState {
  if (stock <= 0) return { tone: "out", label: "Out of stock" };
  if (stock <= LOW_STOCK_THRESHOLD)
    return { tone: "low", label: `Only ${stock} left` };
  return { tone: "in", label: "In stock" };
}
