-- AlterTable
ALTER TABLE "product" ADD COLUMN     "origin_countries" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX "product_origin_countries_idx" ON "product" USING GIN ("origin_countries");

-- CreateIndex
CREATE INDEX "product_taste_notes_idx" ON "product" USING GIN ("taste_notes");

-- Backfill: fills only the new column (no other column changes). Same rule as
-- src/lib/origin.ts: text before the first comma, split on "&", trimmed, blanks dropped.
UPDATE "product"
SET "origin_countries" = ARRAY(
  SELECT btrim(part)
  FROM unnest(string_to_array(split_part("origin", ',', 1), '&')) AS part
  WHERE btrim(part) <> ''
);
