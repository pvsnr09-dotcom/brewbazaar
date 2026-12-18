import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { VisibilityToggle } from "@/components/admin/visibility-toggle";
import { BlockSkeleton } from "@/components/page-shell";
import { productTypeLabel } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { adminProductsQuerySchema } from "@/lib/validation/admin";
import { listAdminProducts } from "@/server/admin-products";
import { requireAdmin } from "@/server/auth/current-user";

export const metadata: Metadata = {
  title: "Admin · Products",
  robots: { index: false, follow: false },
};

const CONTROL =
  "mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown";

export default function AdminProductsPage({
  searchParams,
}: PageProps<"/admin/products">) {
  // No heading in the static shell: nothing is shown until the role is checked.
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<BlockSkeleton label="Loading products…" />}>
        <ProductsList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ProductsList({
  searchParams,
}: Pick<PageProps<"/admin/products">, "searchParams">) {
  const params = await searchParams;
  // Server-side role check: logged out → login; any role but ADMIN → not found.
  await requireAdmin("/admin/products");
  const query = adminProductsQuerySchema.parse(params);
  const saved = typeof params.saved === "string" ? params.saved : null;
  const products = await listAdminProducts(query);
  const savedProduct = saved ? products.find((p) => p.slug === saved) : null;

  return (
    <section data-testid="admin-products">
      <AdminNav current="products" />
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">
          Products
        </h1>
        <Link
          href="/admin/products/new"
          data-testid="admin-new-product"
          className="inline-flex min-h-11 items-center rounded-full bg-brown px-5 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
        >
          Add a product
        </Link>
      </div>

      {saved && (
        <p
          role="status"
          data-testid="admin-saved"
          className="mt-4 rounded-xl border border-tea/40 bg-tea-soft p-4 text-sm"
        >
          Saved
          {savedProduct ? ` “${savedProduct.name}”` : ""}.{" "}
          {savedProduct?.isActive !== false && (
            <Link
              href={`/products/${saved}`}
              className="font-semibold underline underline-offset-4"
            >
              View it in the shop
            </Link>
          )}
        </p>
      )}

      <form
        method="get"
        role="search"
        aria-label="Filter products"
        className="mt-6 grid gap-4 sm:grid-cols-[1fr_200px_auto] sm:items-end"
      >
        <div>
          <label htmlFor="admin-q" className="block text-sm font-medium">
            Search name, slug or origin
          </label>
          <input
            id="admin-q"
            name="q"
            type="search"
            defaultValue={query.q ?? ""}
            maxLength={60}
            data-testid="admin-search"
            className={CONTROL}
          />
        </div>
        <div>
          <label htmlFor="admin-type" className="block text-sm font-medium">
            Type
          </label>
          <select
            id="admin-type"
            name="type"
            defaultValue={query.type ?? ""}
            data-testid="admin-type"
            className={CONTROL}
          >
            <option value="">Tea and coffee</option>
            <option value="TEA">Tea</option>
            <option value="COFFEE">Coffee</option>
          </select>
        </div>
        <button
          type="submit"
          data-testid="admin-filter"
          className="min-h-11 rounded-full border border-brown px-5 font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
        >
          Filter
        </button>
      </form>

      <p className="mt-6 text-sm text-brown-muted" data-testid="admin-count">
        {products.length} {products.length === 1 ? "product" : "products"}
        {query.q || query.type ? " match" : ""}
      </p>

      {products.length === 0 ? (
        <p
          data-testid="admin-empty"
          className="mt-4 rounded-2xl border border-dashed border-line p-6 text-brown-muted"
        >
          No products match. Try another search or{" "}
          <Link href="/admin/products" className="underline underline-offset-4">
            clear the filters
          </Link>
          .
        </p>
      ) : (
        <div
          className="relative mt-4 overflow-x-auto rounded-2xl border border-line bg-white/60"
          role="region"
          aria-label="Products table"
          tabIndex={0}
        >
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-line text-brown-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Product
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Type
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  100 g
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  250 g
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  In the shop
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr
                  key={product.id}
                  data-testid="admin-product-row"
                  data-slug={product.slug}
                  className="border-b border-line last:border-0"
                >
                  <th scope="row" className="px-4 py-3 font-medium">
                    {product.name}
                    <span className="block text-xs font-normal text-brown-muted">
                      {product.slug}
                    </span>
                  </th>
                  <td className="px-4 py-3">
                    {productTypeLabel(product.type)}
                  </td>
                  {[100, 250].map((size) => {
                    const pack = product.packs.find(
                      (p) => p.sizeGrams === size,
                    );
                    return (
                      <td
                        key={size}
                        className="px-4 py-3"
                        data-testid={`admin-pack-${size}`}
                      >
                        {pack ? (
                          <>
                            {formatPrice(pack.pricePaise)}
                            <span
                              className={`block text-xs ${pack.stock === 0 ? "font-semibold text-coffee" : "text-brown-muted"}`}
                            >
                              Stock{" "}
                              <span data-testid={`admin-stock-${size}`}>
                                {pack.stock}
                              </span>
                            </span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    );
                  })}
                  <td className="px-4 py-3" data-testid="admin-active">
                    {product.isActive ? "Visible" : "Hidden"}
                  </td>
                  <td className="px-4 py-3">
                    <span className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/products/${product.id}/edit`}
                        aria-label={`Edit ${product.name}`}
                        data-testid="admin-edit"
                        className="inline-flex min-h-11 items-center rounded-full px-4 font-medium underline underline-offset-4 hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
                      >
                        Edit
                      </Link>
                      <VisibilityToggle
                        productId={product.id}
                        productName={product.name}
                        isActive={product.isActive}
                      />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
