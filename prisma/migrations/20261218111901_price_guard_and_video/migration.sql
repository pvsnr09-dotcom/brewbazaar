-- Phase 9.1 wrong-price guard + 9.2 product video. Additive only.
-- AlterTable
ALTER TABLE "product" ADD COLUMN     "youtube_video_id" TEXT;

-- AlterTable
-- Added nullable, backfilled to 50% of the current price (rounded half up, integer paise),
-- then made required.
ALTER TABLE "product_variant" ADD COLUMN     "min_price_paise" INTEGER;
UPDATE "product_variant" SET "min_price_paise" = ("price_paise" + 1) / 2;
ALTER TABLE "product_variant" ALTER COLUMN "min_price_paise" SET NOT NULL;

-- CreateTable
CREATE TABLE "price_alert" (
    "id" TEXT NOT NULL,
    "variant_id" TEXT,
    "product_name" TEXT NOT NULL,
    "size_grams" INTEGER NOT NULL,
    "attempted_price_paise" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "detail" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_alert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "price_alert_created_at_idx" ON "price_alert"("created_at");

-- AddForeignKey
ALTER TABLE "price_alert" ADD CONSTRAINT "price_alert_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written CHECK constraints (CLAUDE.md: one-table rules also live in the DB).
ALTER TABLE "product_variant" ADD CONSTRAINT "product_variant_min_price_check"
  CHECK ("min_price_paise" > 0 AND "min_price_paise" <= "price_paise");
ALTER TABLE "product" ADD CONSTRAINT "product_youtube_video_id_check"
  CHECK ("youtube_video_id" IS NULL OR "youtube_video_id" ~ '^[A-Za-z0-9_-]{11}$');
ALTER TABLE "price_alert" ADD CONSTRAINT "price_alert_reason_check"
  CHECK ("reason" IN ('BELOW_MIN', 'DISCOUNT_OVER_70', 'BELOW_FLOOR', 'AI'));
ALTER TABLE "price_alert" ADD CONSTRAINT "price_alert_source_check"
  CHECK ("source" IN ('checkout', 'subscription', 'ai-scan'));
ALTER TABLE "price_alert" ADD CONSTRAINT "price_alert_attempted_price_check"
  CHECK ("attempted_price_paise" >= 0);
