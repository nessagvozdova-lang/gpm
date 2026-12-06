BEGIN;
UPDATE "Product" SET "price" = CAST(ROUND("price" * 19.4) AS INTEGER), "comparePrice" = CASE WHEN "comparePrice" IS NULL THEN NULL ELSE CAST(ROUND("comparePrice" * 19.4) AS INTEGER) END WHERE NOT EXISTS (SELECT 1 FROM "StoreSetting" WHERE "key" = 'store-currency');
UPDATE "Discount" SET "minimum" = CAST(ROUND("minimum" * 19.4) AS INTEGER) WHERE NOT EXISTS (SELECT 1 FROM "StoreSetting" WHERE "key" = 'store-currency');
ALTER TABLE "Order" ALTER COLUMN "currency" SET DEFAULT 'MDL';
INSERT INTO "StoreSetting" ("key","value") VALUES ('store-currency','{"currency":"MDL","catalogConvertedAtRate":19.4}'::jsonb) ON CONFLICT("key") DO NOTHING;
COMMIT;
