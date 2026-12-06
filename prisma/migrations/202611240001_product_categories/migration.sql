CREATE TABLE "_ProductCategories" (
  "A" TEXT NOT NULL,
  "B" TEXT NOT NULL,
  CONSTRAINT "_ProductCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "_ProductCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "Product" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "_ProductCategories_AB_unique" ON "_ProductCategories" ("A", "B");
CREATE INDEX "_ProductCategories_B_index" ON "_ProductCategories" ("B");

INSERT INTO "_ProductCategories" ("A", "B")
SELECT "categoryId", "id" FROM "Product";
