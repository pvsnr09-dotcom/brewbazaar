import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { aiMode } from "@/server/ai/config";
import { BatchForm } from "@/components/admin/batch-form";
import {
  ProductForm,
  type ProductFormValues,
} from "@/components/admin/product-form";
import { BlockSkeleton } from "@/components/page-shell";
import { paiseToRupees } from "@/lib/money";
import { youtubeWatchUrl } from "@/lib/youtube";
import { type AdminProduct, getAdminProduct } from "@/server/admin-products";
import { requireAdmin } from "@/server/auth/current-user";

export const metadata: Metadata = {
  title: "Admin · Edit product",
  robots: { index: false, follow: false },
};

export default function EditProductPage({
  params,
}: PageProps<"/admin/products/[id]/edit">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading product…" />}>
        <EditProduct params={params} />
      </Suspense>
    </div>
  );
}

function toFormValues(product: AdminProduct): ProductFormValues {
  const pack = (size: number) =>
    product.packs.find((p) => p.sizeGrams === size);
  const price = (size: number) => {
    const p = pack(size);
    return p ? paiseToRupees(p.pricePaise) : "";
  };
  const minPrice = (size: number) => {
    const p = pack(size);
    return p ? paiseToRupees(p.minPricePaise) : "";
  };
  return {
    name: product.name,
    slug: product.slug,
    type: product.type,
    origin: product.origin,
    description: product.description,
    tasteNotes: product.tasteNotes,
    roastLevel: product.roastLevel ?? "",
    imageUrl: product.imageUrl ?? "",
    brewWaterMl: String(product.brewWaterMl),
    brewTempC: String(product.brewTempC),
    brewTimeSec: String(product.brewTimeSec),
    price100: price(100),
    stock100: String(pack(100)?.stock ?? ""),
    price250: price(250),
    stock250: String(pack(250)?.stock ?? ""),
    min100: minPrice(100),
    min250: minPrice(250),
    youtubeUrl: product.youtubeVideoId
      ? youtubeWatchUrl(product.youtubeVideoId)
      : "",
  };
}

async function EditProduct({
  params,
}: Pick<PageProps<"/admin/products/[id]/edit">, "params">) {
  const { id } = await params;
  await requireAdmin(`/admin/products/${id}/edit`);
  const product = await getAdminProduct(id);
  if (!product) notFound();
  return (
    <section>
      <AdminNav current="products" />
      <h1 className="mt-6 font-display text-3xl font-semibold sm:text-4xl">
        Edit “{product.name}”
      </h1>
      <p className="mt-2 text-sm text-brown-muted">
        {product.isActive
          ? "Visible in the shop."
          : "Hidden from the shop. Show it again from the products list."}
      </p>
      <div className="mt-6">
        <ProductForm
          mode="edit"
          productId={product.id}
          initial={toFormValues(product)}
          aiAvailable={aiMode() !== "off"}
        />
      </div>
      <section aria-labelledby="batches-heading" className="mt-10">
        <h2 id="batches-heading" className="font-display text-xl font-semibold">
          Expiry batches
        </h2>
        <p className="mt-1 text-sm text-brown-muted">
          Each batch adds its packs to the stock above. Orders sell the batch
          that expires first; expired batches are never sold.
        </p>
        <div className="mt-4">
          <BatchForm productId={product.id} />
        </div>
      </section>
    </section>
  );
}
