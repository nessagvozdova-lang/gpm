ALTER TABLE "ProductVariant" ADD COLUMN "imageUrl" TEXT;
ALTER TABLE "Payment" ADD COLUMN "refundReference" TEXT;
CREATE UNIQUE INDEX "Payment_refundReference_key" ON "Payment"("refundReference");
