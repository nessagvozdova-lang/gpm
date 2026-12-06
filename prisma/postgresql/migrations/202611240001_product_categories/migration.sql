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


ALTER TABLE "_ProductCategories" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "_ProductCategories" FROM PUBLIC;
CREATE POLICY gpm_commerce_server_only ON "_ProductCategories"
FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
DO $gpm$
DECLARE client_role text;
BEGIN
  FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = client_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE "_ProductCategories" FROM %I', client_role);
    END IF;
  END LOOP;
END
$gpm$;
