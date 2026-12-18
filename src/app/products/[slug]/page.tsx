import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";
import { AddToCart } from "@/components/add-to-cart";
import { ProductVideo } from "@/components/product-video";
import { ReviewFormSlot, ReviewsSection } from "@/components/reviews-section";
import { TypeBadge } from "@/components/type-badge";
import { formatBrewTime } from "@/lib/brew";
import { GRIND_VALUES, roastLevelLabel } from "@/lib/labels";
import { metaDescription } from "@/lib/meta";
import { getCatalogProduct, getCatalogReviews } from "@/server/catalog";
import { getProductPacks } from "@/server/products";

// Params are request data (no generateStaticParams, because the build has no database), so the
// metadata and the body resolve at request time.
export async function generateMetadata({
  params,
}: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getCatalogProduct(slug);
  if (!product) return { title: "Product not found" };
  return {
    title: product.name,
    description: metaDescription(product.description),
  };
}

/** ?size=250&grind=ESPRESSO restores a choice made before logging in; bad values are ignored. */
const selectionSchema = z.object({
  size: z.coerce
    .number()
    .pipe(z.union([z.literal(100), z.literal(250)]))
    .optional()
    .catch(undefined),
  grind: z.enum(GRIND_VALUES).optional().catch(undefined),
});

export default function ProductPage({
  params,
  searchParams,
}: PageProps<"/products/[slug]">) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link
        href="/products"
        className="text-sm font-medium text-brown-muted underline-offset-4 hover:underline"
      >
        ← All teas &amp; coffees
      </Link>
      <Suspense fallback={<ProductSkeleton />}>
        <ProductDetails params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ProductDetails({
  params,
  searchParams,
}: PageProps<"/products/[slug]">) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const selection = selectionSchema.parse({
    size: typeof query.size === "string" ? query.size : undefined,
    grind: typeof query.grind === "string" ? query.grind : undefined,
  });
  // Descriptive content is cached (tag product:<slug>); price and stock are read fresh on every
  // request so they're right even straight after a purchase.
  // Packs carry the day's expiry markdown: always read at request time.
  await connection();
  const [product, packs, reviews] = await Promise.all([
    getCatalogProduct(slug),
    getProductPacks(slug),
    getCatalogReviews(slug),
  ]);
  // Unknown slugs normally get a real 404 from src/proxy.ts before rendering; this covers a
  // product hidden between that check and this read.
  if (!product || !packs || packs.length === 0) notFound();

  return (
    <>
      <article
        className="mt-6 grid gap-8 md:grid-cols-2"
        data-testid="product-detail"
      >
        <Image
          src={product.imageUrl}
          alt={`${product.name}: ${product.type === "TEA" ? "tea" : "coffee"} illustration`}
          width={400}
          height={300}
          unoptimized
          loading="eager"
          fetchPriority="high"
          className="h-auto w-full rounded-2xl border border-line"
        />

        <div>
          <div className="flex flex-wrap items-center gap-3">
            <TypeBadge type={product.type} />
            {product.roastLevel && (
              <span
                className="text-sm font-medium text-coffee"
                data-testid="product-detail-roast"
              >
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
          <p
            data-testid="product-detail-origin"
            className="mt-2 text-brown-muted"
          >
            {product.origin}
          </p>
          <ul
            className="mt-3 flex flex-wrap gap-1.5"
            aria-label="Taste notes"
            data-testid="product-detail-notes"
          >
            {product.tasteNotes.map((note) => (
              <li
                key={note}
                className="rounded-full bg-cream-deep px-2.5 py-0.5 text-sm"
              >
                {note}
              </li>
            ))}
          </ul>
          <p
            className="mt-4 leading-relaxed"
            data-testid="product-detail-description"
          >
            {product.description}
          </p>
          <div className="mt-6">
            <AddToCart
              slug={product.slug}
              productType={product.type}
              packs={packs}
              initialSizeGrams={selection.size}
              initialGrind={selection.grind}
            />
            <Link
              href={`/subscribe/${product.slug}`}
              // A protected page: for most visitors a prefetch would only fetch the login redirect.
              prefetch={false}
              data-testid="subscribe-link"
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-brown px-6 font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
            >
              Subscribe monthly
            </Link>
          </div>
        </div>

        <section
          aria-labelledby="brew-guide-heading"
          data-testid="brew-guide"
          className="rounded-2xl border border-line bg-white/60 p-6 md:col-span-2"
        >
          <h2
            id="brew-guide-heading"
            className="font-display text-xl font-semibold"
          >
            Brewing guide
          </h2>
          <dl className="mt-4 grid grid-cols-3 gap-4 text-center">
            <div>
              <dt className="text-sm text-brown-muted">Water</dt>
              <dd
                className="mt-1 text-lg font-semibold"
                data-testid="brew-water"
              >
                {product.brewWaterMl} ml
              </dd>
            </div>
            <div>
              <dt className="text-sm text-brown-muted">Temperature</dt>
              <dd
                className="mt-1 text-lg font-semibold"
                data-testid="brew-temp"
              >
                {product.brewTempC} °C
              </dd>
            </div>
            <div>
              <dt className="text-sm text-brown-muted">Steeping time</dt>
              <dd
                className="mt-1 text-lg font-semibold"
                data-testid="brew-time"
              >
                {formatBrewTime(product.brewTimeSec)}
              </dd>
            </div>
          </dl>
        </section>

        {product.youtubeVideoId && (
          <section
            aria-labelledby="brew-video-heading"
            data-testid="brew-video"
            className="rounded-2xl border border-line bg-white/60 p-6 md:col-span-2"
          >
            <h2
              id="brew-video-heading"
              className="font-display text-xl font-semibold"
            >
              Watch how it&apos;s brewed
            </h2>
            <ProductVideo
              videoId={product.youtubeVideoId}
              productName={product.name}
            />
          </section>
        )}
      </article>
      {reviews && (
        <ReviewsSection
          data={reviews}
          form={
            <Suspense
              fallback={<p className="text-sm text-brown-muted">Loading…</p>}
            >
              <ReviewFormSlot slug={product.slug} />
            </Suspense>
          }
        />
      )}
    </>
  );
}

function ProductSkeleton() {
  return (
    <div role="status" className="mt-6 grid gap-8 md:grid-cols-2">
      <span className="sr-only">Loading product…</span>
      <div
        className="aspect-[4/3] animate-pulse rounded-2xl bg-cream-deep"
        aria-hidden="true"
      />
      <div className="space-y-3" aria-hidden="true">
        <div className="h-5 w-16 animate-pulse rounded-full bg-cream-deep" />
        <div className="h-9 w-2/3 animate-pulse rounded bg-cream-deep" />
        <div className="h-5 w-1/3 animate-pulse rounded bg-cream-deep" />
        <div className="h-24 animate-pulse rounded bg-cream-deep" />
      </div>
    </div>
  );
}
