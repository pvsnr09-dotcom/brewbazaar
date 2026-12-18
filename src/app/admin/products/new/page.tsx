import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { aiMode } from "@/server/ai/config";
import {
  EMPTY_PRODUCT_FORM,
  ProductForm,
} from "@/components/admin/product-form";
import { BlockSkeleton } from "@/components/page-shell";
import { requireAdmin } from "@/server/auth/current-user";

export const metadata: Metadata = {
  title: "Admin · New product",
  robots: { index: false, follow: false },
};

export default function NewProductPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading…" />}>
        <NewProduct />
      </Suspense>
    </div>
  );
}

async function NewProduct() {
  await requireAdmin("/admin/products/new");
  return (
    <section>
      <AdminNav current="products" />
      <h1 className="mt-6 font-display text-3xl font-semibold sm:text-4xl">
        Add a product
      </h1>
      <div className="mt-6">
        <ProductForm
          mode="create"
          initial={EMPTY_PRODUCT_FORM}
          aiAvailable={aiMode() !== "off"}
        />
      </div>
    </section>
  );
}
