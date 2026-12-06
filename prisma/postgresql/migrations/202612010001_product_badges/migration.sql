ALTER TABLE "Product" ADD COLUMN "badge" TEXT CHECK ("badge" IS NULL OR "badge" IN ('new', 'bestseller', 'top', 'sale'));
