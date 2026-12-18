-- CreateEnum
CREATE TYPE "subscription_status" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateTable
CREATE TABLE "subscription" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "grind" "grind",
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "status" "subscription_status" NOT NULL DEFAULT 'ACTIVE',
    "full_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "line1" TEXT NOT NULL,
    "line2" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "next_run_at" TIMESTAMP(3) NOT NULL,
    "last_run_at" TIMESTAMP(3),
    "last_result" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "subscription_user_id_idx" ON "subscription"("user_id");

-- CreateIndex
CREATE INDEX "subscription_status_next_run_at_idx" ON "subscription"("status", "next_run_at");

-- AddForeignKey
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Phase 7e: single-table rules, as a backstop to Zod (src/lib/validation/subscription.ts)
-- and src/server/subscriptions.ts. The coffee-needs-a-grind rule spans tables and lives in src/server.
ALTER TABLE "subscription"
  ADD CONSTRAINT "subscription_quantity_range_check" CHECK ("quantity" BETWEEN 1 AND 10),
  ADD CONSTRAINT "subscription_phone_format_check" CHECK ("phone" ~ '^[0-9]{10}$'),
  ADD CONSTRAINT "subscription_pincode_format_check" CHECK ("pincode" ~ '^[1-9][0-9]{5}$');
