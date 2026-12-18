-- CreateEnum
CREATE TYPE "summary_status" AS ENUM ('OK', 'STALE');

-- CreateTable
CREATE TABLE "review" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_summary" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "tags" TEXT[],
    "review_count" INTEGER NOT NULL,
    "model" TEXT NOT NULL,
    "generated_at" TIMESTAMP(3) NOT NULL,
    "status" "summary_status" NOT NULL DEFAULT 'OK',

    CONSTRAINT "review_summary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "review_product_id_created_at_idx" ON "review"("product_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "review_user_id_product_id_key" ON "review"("user_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "review_summary_product_id_key" ON "review_summary"("product_id");

-- AddForeignKey
ALTER TABLE "review" ADD CONSTRAINT "review_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review" ADD CONSTRAINT "review_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_summary" ADD CONSTRAINT "review_summary_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Single-table rules, as a backstop to Zod (src/lib/validation/review.ts) and src/server/reviews.ts.
ALTER TABLE "review"
  ADD CONSTRAINT "review_rating_range_check" CHECK ("rating" BETWEEN 1 AND 5),
  ADD CONSTRAINT "review_body_length_check" CHECK (char_length(btrim("body")) BETWEEN 10 AND 1000);

ALTER TABLE "review_summary"
  ADD CONSTRAINT "review_summary_review_count_check" CHECK ("review_count" >= 3),
  ADD CONSTRAINT "review_summary_tags_count_check" CHECK (cardinality("tags") BETWEEN 3 AND 4),
  ADD CONSTRAINT "review_summary_summary_length_check" CHECK (char_length("summary") BETWEEN 20 AND 800);
