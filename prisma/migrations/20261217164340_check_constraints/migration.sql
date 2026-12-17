-- Single-table business rules, enforced by the database as a backstop to Zod and src/server.
-- Cross-table rules (coffee lines need a grind, tea lines have none) can't be CHECKs
-- because they depend on product.type, so they are enforced in src/server.

-- Tea has no roast level; coffee always has one.
ALTER TABLE "product"
  ADD CONSTRAINT "product_roast_level_matches_type_check"
  CHECK (
    ("type" = 'TEA' AND "roast_level" IS NULL)
    OR ("type" = 'COFFEE' AND "roast_level" IS NOT NULL)
  );

-- Pack sizes, prices and stock.
ALTER TABLE "product_variant"
  ADD CONSTRAINT "product_variant_stock_non_negative_check" CHECK ("stock" >= 0),
  ADD CONSTRAINT "product_variant_price_paise_positive_check" CHECK ("price_paise" > 0),
  ADD CONSTRAINT "product_variant_size_grams_allowed_check" CHECK ("size_grams" IN (100, 250));

-- Line quantities.
ALTER TABLE "cart_item"
  ADD CONSTRAINT "cart_item_quantity_positive_check" CHECK ("quantity" > 0);

ALTER TABLE "order_item"
  ADD CONSTRAINT "order_item_quantity_positive_check" CHECK ("quantity" > 0);

-- One cart line per (cart, variant, grind). By default Postgres treats NULLs as distinct,
-- which would allow duplicate tea lines (grind NULL). Recreate the Prisma-generated index
-- under the same name with NULLS NOT DISTINCT (Postgres 15+), so Prisma sees no drift.
DROP INDEX "cart_item_cart_id_variant_id_grind_key";
CREATE UNIQUE INDEX "cart_item_cart_id_variant_id_grind_key"
  ON "cart_item" ("cart_id", "variant_id", "grind") NULLS NOT DISTINCT;
