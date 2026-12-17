export type ProductTypeValue = "TEA" | "COFFEE";
export type RoastLevelValue = "LIGHT" | "MEDIUM" | "MEDIUM_DARK" | "DARK";

const TYPE_LABELS: Record<ProductTypeValue, string> = {
  TEA: "Tea",
  COFFEE: "Coffee",
};

const ROAST_LABELS: Record<RoastLevelValue, string> = {
  LIGHT: "Light roast",
  MEDIUM: "Medium roast",
  MEDIUM_DARK: "Medium-dark roast",
  DARK: "Dark roast",
};

/** "TEA" → "Tea", "COFFEE" → "Coffee". */
export function productTypeLabel(type: ProductTypeValue): string {
  return TYPE_LABELS[type];
}

/** "MEDIUM_DARK" → "Medium-dark roast". */
export function roastLevelLabel(level: RoastLevelValue): string {
  return ROAST_LABELS[level];
}
