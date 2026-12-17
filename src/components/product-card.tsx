"use client";

// A client component on purpose: the server then sends each card as ~400 bytes of product data
// instead of its whole rendered element tree (~6 KB), which cut /products' RSC payload and the
// per-request render work (Phase 3 filter benchmark; see docs/phase-3-report.md).
import Image from "next/image";
import Link from "next/link";
import { TypeBadge } from "@/components/type-badge";
import { roastLevelLabel } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import type { ProductListItem } from "@/server/products";

type Props = {
  product: ProductListItem;
  /** Cards in the first row load eagerly; the very first one also gets high fetch priority. */
  index: number;
};

export function ProductCard({ product, index }: Props) {
  const kind =
    product.type === "TEA"
      ? "tea leaf"
      : `${roastLevelLabel(product.roastLevel ?? "MEDIUM").toLowerCase()} coffee bean`;

  return (
    <Link
      href={`/products/${product.slug}`}
      data-testid="product-card"
      data-product-type={product.type}
      data-product-slug={product.slug}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white/60 transition hover:-translate-y-0.5 hover:border-brown-muted hover:shadow-md focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brown"
    >
      <div className="relative">
        <Image
          src={product.imageUrl}
          alt={`${product.name}: ${kind} illustration`}
          width={400}
          height={300}
          unoptimized
          loading={index < 4 ? "eager" : "lazy"}
          fetchPriority={index === 0 ? "high" : "auto"}
          className="h-auto w-full"
        />
        {product.isSoldOut && (
          <span
            data-testid="sold-out-badge"
            className="absolute top-3 right-3 rounded-full bg-brown px-3 py-1 text-xs font-semibold text-cream"
          >
            Sold out
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h2
            data-testid="product-name"
            className="font-display text-lg leading-snug font-semibold"
          >
            {product.name}
          </h2>
          <TypeBadge type={product.type} />
        </div>

        <p data-testid="product-origin" className="text-sm text-brown-muted">
          {product.origin}
        </p>

        {product.roastLevel && (
          <p
            data-testid="product-roast"
            className="text-sm font-medium text-coffee"
          >
            {roastLevelLabel(product.roastLevel)}
          </p>
        )}

        <ul
          data-testid="product-taste-notes"
          className="flex flex-wrap gap-1.5"
          aria-label="Taste notes"
        >
          {product.tasteNotes.map((note) => (
            <li
              key={note}
              data-testid="taste-note"
              className="rounded-full bg-cream-deep px-2 py-0.5 text-xs text-brown"
            >
              {note}
            </li>
          ))}
        </ul>

        <p
          data-testid="product-price"
          className="mt-auto pt-2 text-base font-semibold"
        >
          <span className="text-sm font-normal text-brown-muted">from </span>
          {formatPrice(product.fromPricePaise)}
        </p>
      </div>
    </Link>
  );
}
