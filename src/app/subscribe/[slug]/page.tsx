import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";
import { BlockSkeleton } from "@/components/page-shell";
import { SubscribeForm } from "@/components/subscribe-form";
import { requireUser } from "@/server/auth/current-user";
import { getCatalogProduct } from "@/server/catalog";
import { getProductPacks } from "@/server/products";

export const metadata: Metadata = { title: "Subscribe monthly" };

const sizeSchema = z.coerce
  .number()
  .pipe(z.union([z.literal(100), z.literal(250)]))
  .optional()
  .catch(undefined);

export default function SubscribePage({
  params,
  searchParams,
}: PageProps<"/subscribe/[slug]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading…" />}>
        <SubscribeContents params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SubscribeContents({
  params,
  searchParams,
}: PageProps<"/subscribe/[slug]">) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  // Server-side check (the proxy's cookie check is only optimistic).
  await requireUser(`/subscribe/${slug}`);
  // Packs carry the day's expiry markdown: always read at request time.
  await connection();
  const [product, packs] = await Promise.all([
    getCatalogProduct(slug),
    getProductPacks(slug),
  ]);
  if (!product || !packs || packs.length === 0) notFound();

  return (
    <>
      <Link
        href={`/products/${product.slug}`}
        className="text-sm font-medium text-brown-muted underline-offset-4 hover:underline"
      >
        ← Back to {product.name}
      </Link>
      <h1
        className="mt-4 font-display text-3xl font-semibold sm:text-4xl"
        data-testid="subscribe-heading"
      >
        Subscribe monthly: {product.name}
      </h1>
      <p className="mt-2 text-brown-muted">
        One order a month, paid with the test card. Cancel any time from your
        account page.
      </p>
      <div className="mt-8">
        <SubscribeForm
          slug={product.slug}
          productType={product.type}
          packs={packs}
          initialSizeGrams={sizeSchema.parse(
            typeof query.size === "string" ? query.size : undefined,
          )}
        />
      </div>
    </>
  );
}
