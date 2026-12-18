-- CreateEnum
CREATE TYPE "coupon_type" AS ENUM ('PERCENT', 'FLAT');

-- CreateEnum
CREATE TYPE "ticket_status" AS ENUM ('OPEN', 'RESOLVED');

-- AlterTable
ALTER TABLE "cart" ADD COLUMN     "coupon_code" TEXT;

-- AlterTable
ALTER TABLE "order" ADD COLUMN     "coupon_code" TEXT,
ADD COLUMN     "discount_paise" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "coupon" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "type" "coupon_type" NOT NULL,
    "value" INTEGER NOT NULL,
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_ticket" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "user_id" TEXT,
    "email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ticket_status" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_ticket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coupon_code_key" ON "coupon"("code");

-- CreateIndex
CREATE UNIQUE INDEX "support_ticket_number_key" ON "support_ticket"("number");

-- CreateIndex
CREATE INDEX "support_ticket_user_id_idx" ON "support_ticket"("user_id");

-- AddForeignKey
ALTER TABLE "support_ticket" ADD CONSTRAINT "support_ticket_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written CHECK constraints.
ALTER TABLE "coupon" ADD CONSTRAINT "coupon_code_format_check"
  CHECK ("code" ~ '^[A-Z0-9]{3,20}$');
ALTER TABLE "coupon" ADD CONSTRAINT "coupon_value_check"
  CHECK (("type" = 'PERCENT' AND "value" BETWEEN 1 AND 90) OR ("type" = 'FLAT' AND "value" > 0));
ALTER TABLE "coupon" ADD CONSTRAINT "coupon_min_order_check" CHECK ("min_order_paise" >= 0);
ALTER TABLE "order" ADD CONSTRAINT "order_discount_check"
  CHECK ("discount_paise" >= 0 AND "discount_paise" <= "total_paise" + "discount_paise");
