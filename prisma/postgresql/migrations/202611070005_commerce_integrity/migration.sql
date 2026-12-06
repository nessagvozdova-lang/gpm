ALTER TABLE "Inventory" ADD CONSTRAINT "Inventory_gpm_integrity" CHECK (NOT ("quantity" < 0));
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_gpm_integrity" CHECK (NOT ("quantity" < 1 OR "quantity" > 20));
ALTER TABLE "Product" ADD CONSTRAINT "Product_gpm_integrity" CHECK (NOT ("price" < 1 OR ("comparePrice" IS NOT NULL AND "comparePrice" < "price")));
ALTER TABLE "Order" ADD CONSTRAINT "Order_gpm_integrity" CHECK (NOT ("subtotal" < 0 OR "shipping" < 0 OR "discount" < 0 OR "discount" > "subtotal" OR "total" <> "subtotal" + "shipping" - "discount"));
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_gpm_integrity" CHECK (NOT ("quantity" < 1 OR "price" < 1));
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_gpm_integrity" CHECK (NOT ("percent" < 1 OR "percent" > 90 OR "minimum" < 0 OR "uses" < 0 OR "uses" > "maxUses" OR "maxUses" < 1));
ALTER TABLE "Review" ADD CONSTRAINT "Review_gpm_integrity" CHECK (NOT ("rating" < 1 OR "rating" > 5));
ALTER TABLE "User" ADD CONSTRAINT "User_gpm_integrity" CHECK (NOT ("role" NOT IN ('CUSTOMER','ADMIN')));
