import { productTypeLabel, type ProductTypeValue } from "@/lib/labels";

const STYLES: Record<ProductTypeValue, string> = {
  TEA: "bg-tea-soft text-tea",
  COFFEE: "bg-coffee-soft text-coffee",
};

export function TypeBadge({ type }: { type: ProductTypeValue }) {
  return (
    <span
      data-testid="product-type-badge"
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLES[type]}`}
    >
      {productTypeLabel(type)}
    </span>
  );
}
