-- Phase 4: single-table rules for orders, as a backstop to Zod (src/lib/validation/checkout.ts)
-- and src/server/checkout.ts. Additive only: no existing rows are changed (both databases had
-- no orders when this was written).

ALTER TABLE "order"
  ADD CONSTRAINT "order_total_paise_positive_check" CHECK ("total_paise" > 0),
  -- Stored as the 10 digits; "+91" and spaces are stripped by the checkout schema.
  ADD CONSTRAINT "order_phone_format_check" CHECK ("phone" ~ '^[0-9]{10}$'),
  -- Indian pincodes: 6 digits, never starting with 0.
  ADD CONSTRAINT "order_pincode_format_check" CHECK ("pincode" ~ '^[1-9][0-9]{5}$');

-- Snapshot lines: a real price and one of the two pack sizes.
ALTER TABLE "order_item"
  ADD CONSTRAINT "order_item_unit_price_paise_positive_check" CHECK ("unit_price_paise" > 0),
  ADD CONSTRAINT "order_item_size_grams_allowed_check" CHECK ("size_grams" IN (100, 250));
