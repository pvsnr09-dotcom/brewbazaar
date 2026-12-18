-- Phase 9.3 order tracking. Additive only; the payment status column is unchanged.
-- CreateEnum
CREATE TYPE "fulfilment_status" AS ENUM ('PLACED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED');

-- AlterTable
ALTER TABLE "order" ADD COLUMN     "courier_name" TEXT,
ADD COLUMN     "fulfilment_status" "fulfilment_status" NOT NULL DEFAULT 'PLACED',
ADD COLUMN     "tracking_number" TEXT;

-- CreateTable
CREATE TABLE "order_status_event" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "status" "fulfilment_status" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "by_user_id" TEXT,

    CONSTRAINT "order_status_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "order_status_event_order_id_at_idx" ON "order_status_event"("order_id", "at");

-- AddForeignKey
ALTER TABLE "order_status_event" ADD CONSTRAINT "order_status_event_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_event" ADD CONSTRAINT "order_status_event_by_user_id_fkey" FOREIGN KEY ("by_user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Every existing PAID order starts its timeline with PLACED at the time it was created.
INSERT INTO "order_status_event" ("id", "order_id", "status", "at", "by_user_id")
SELECT gen_random_uuid()::text, "id", 'PLACED', "created_at", NULL
FROM "order" WHERE "status" = 'PAID';

-- Hand-written CHECK constraints.
ALTER TABLE "order" ADD CONSTRAINT "order_courier_name_length_check"
  CHECK ("courier_name" IS NULL OR char_length("courier_name") BETWEEN 2 AND 60);
ALTER TABLE "order" ADD CONSTRAINT "order_tracking_number_format_check"
  CHECK ("tracking_number" IS NULL OR "tracking_number" ~ '^[A-Za-z0-9-]{4,40}$');
