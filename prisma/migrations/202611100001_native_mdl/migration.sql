PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
UPDATE "Product" SET "price" = CAST(ROUND("price" * 19.4) AS INTEGER), "comparePrice" = CASE WHEN "comparePrice" IS NULL THEN NULL ELSE CAST(ROUND("comparePrice" * 19.4) AS INTEGER) END WHERE NOT EXISTS (SELECT 1 FROM "StoreSetting" WHERE "key" = 'store-currency');
UPDATE "Discount" SET "minimum" = CAST(ROUND("minimum" * 19.4) AS INTEGER) WHERE NOT EXISTS (SELECT 1 FROM "StoreSetting" WHERE "key" = 'store-currency');
CREATE TABLE "new_Order" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PLACED',
    "subtotal" INTEGER NOT NULL,
    "shipping" INTEGER NOT NULL,
    "discount" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'MDL',
    "delivery" TEXT NOT NULL,
    "coupon" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tracking" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Order" ("id","number","userId","email","name","phone","address","status","subtotal","shipping","discount","total","currency","delivery","coupon","createdAt","tracking","idempotencyKey") SELECT "id","number","userId","email","name","phone","address","status","subtotal","shipping","discount","total","currency","delivery","coupon","createdAt","tracking","idempotencyKey" FROM "Order";
DROP TABLE "Order";
ALTER TABLE "new_Order" RENAME TO "Order";
CREATE UNIQUE INDEX "Order_number_key" ON "Order"("number");
CREATE UNIQUE INDEX "Order_idempotencyKey_key" ON "Order"("idempotencyKey");
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt");
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");
CREATE TRIGGER "Order_check_insert" BEFORE INSERT ON "Order" WHEN NEW."subtotal" < 0 OR NEW."shipping" < 0 OR NEW."discount" < 0 OR NEW."discount" > NEW."subtotal" OR NEW."total" <> NEW."subtotal" + NEW."shipping" - NEW."discount" BEGIN SELECT RAISE(ABORT, 'GPM data integrity constraint'); END;
CREATE TRIGGER "Order_check_update" BEFORE UPDATE ON "Order" WHEN NEW."subtotal" < 0 OR NEW."shipping" < 0 OR NEW."discount" < 0 OR NEW."discount" > NEW."subtotal" OR NEW."total" <> NEW."subtotal" + NEW."shipping" - NEW."discount" BEGIN SELECT RAISE(ABORT, 'GPM data integrity constraint'); END;
INSERT INTO "StoreSetting" ("key","value") VALUES ('store-currency','{"currency":"MDL","catalogConvertedAtRate":19.4}') ON CONFLICT("key") DO NOTHING;
COMMIT;
PRAGMA foreign_keys=ON;
