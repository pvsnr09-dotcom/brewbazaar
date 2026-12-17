import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TypeBadge } from "@/components/type-badge";
import { roastLevelLabel } from "@/lib/labels";
import { getCatalogProduct } from "@/server/catalog";

// Params are request data (no generateStaticParams, because the build has no database), so
// both the metadata and the product body resolve at request time from the cached lookup.
export async function generateMetadata({
  params,
}: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getCatalogProduct(slug);
  if (!product) return { title: "Product not found" };
  return { title: product.name, description: product.description };
}

export default function ProductPage({ params }: PageProps<"/products/[slug]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link
        href="/products"
        className="text-sm font-medium text-brown-muted underline-offset-4 hover:underline"
      >
        ← All teas &amp; coffees
      </Link>
      <Suspense fallback={<ProductSkeleton />}>
        <ProductDetails params={params} />
      </Suspense>
    </div>
  );
}

async function ProductDetails({
  params,
}: Pick<PageProps<"/products/[slug]">, "params">) {
  const { slug } = await params;
  const product = await getCatalogProduct(slug);
  // Unknown slugs normally get a real 404 from src/proxy.ts before rendering; this covers a
  // product hidden between that check and this read.
  if (!product) notFound();

  return (
    <article className="mt-6" data-testid="product-detail">
      <div className="flex flex-wrap items-center gap-3">
        <TypeBadge type={product.type} />
        {product.roastLevel && (
          <span className="text-sm font-medium text-coffee">
            {roastLevelLabel(product.roastLevel)}
          </span>
        )}
      </div>
      <h1
        data-testid="product-detail-name"
        className="mt-3 font-display text-3xl font-semibold sm:text-4xl"
      >
        {product.name}
      </h1>
      <p data-testid="product-detail-origin" className="mt-2 text-brown-muted">
        {product.origin}
      </p>
      <p className="mt-8 rounded-2xl border border-dashed border-line p-6 text-brown-muted">
        Full details coming in Phase 3.
      </p>
    </article>
  );
}

function ProductSkeleton() {
  return (
    <div role="status" className="mt-6 space-y-3">
      <span className="sr-only">Loading product…</span>
      <div
        className="h-5 w-16 animate-pulse rounded-full bg-cream-deep"
        aria-hidden="true"
      />
      <div
        className="h-9 w-2/3 animate-pulse rounded bg-cream-deep"
        aria-hidden="true"
      />
      <div
        className="h-5 w-1/3 animate-pulse rounded bg-cream-deep"
        aria-hidden="true"
      />
    </div>
  );
}
