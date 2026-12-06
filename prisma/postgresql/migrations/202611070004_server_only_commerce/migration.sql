-- Commerce is accessed through the authorized Next.js server, not the public Data API.
-- This also protects these tables if PostgreSQL is hosted in a Supabase exposed schema.
DO $gpm$
DECLARE
  table_name text;
  client_role text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'User','Category','Product','ProductImage','ProductVariant','Inventory',
    'Cart','CartItem','Address','Order','OrderItem','Payment','Discount','Review',
    'Wishlist','ContactMessage','Newsletter','Banner','RateLimit','StoreSetting'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', table_name);
    EXECUTE format('CREATE POLICY gpm_commerce_server_only ON public.%I FOR ALL TO PUBLIC USING (false) WITH CHECK (false)', table_name);
    FOREACH client_role IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = client_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', table_name, client_role);
      END IF;
    END LOOP;
  END LOOP;
END
$gpm$;
