-- Phase 10.1 expiry batches. Additive only.
-- CreateTable
CREATE TABLE "stock_batch" (
    "id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "written_off_quantity" INTEGER NOT NULL DEFAULT 0,
    "written_off_at" TIMESTAMP(3),

    CONSTRAINT "stock_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_item_batch" (
    "id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "batch_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "order_item_batch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_batch_variant_id_expires_at_idx" ON "stock_batch"("variant_id", "expires_at");

-- CreateIndex
CREATE INDEX "order_item_batch_order_item_id_idx" ON "order_item_batch"("order_item_id");

-- CreateIndex
CREATE INDEX "order_item_batch_batch_id_idx" ON "order_item_batch"("batch_id");

-- AddForeignKey
ALTER TABLE "stock_batch" ADD CONSTRAINT "stock_batch_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_item_batch" ADD CONSTRAINT "order_item_batch_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_item_batch" ADD CONSTRAINT "order_item_batch_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "stock_batch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One batch per pack holding its current stock, expiring 12 months from now.
INSERT INTO "stock_batch" ("id", "variant_id", "quantity", "expires_at", "received_at")
SELECT gen_random_uuid()::text, "id", "stock", NOW() + INTERVAL '12 months', NOW()
FROM "product_variant";

-- Hand-written CHECK constraints.
ALTER TABLE "stock_batch" ADD CONSTRAINT "stock_batch_quantity_non_negative_check"
  CHECK ("quantity" >= 0 AND "written_off_quantity" >= 0);
ALTER TABLE "order_item_batch" ADD CONSTRAINT "order_item_batch_quantity_positive_check"
  CHECK ("quantity" > 0);
