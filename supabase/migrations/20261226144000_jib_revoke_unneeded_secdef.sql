-- Revoke default PUBLIC EXECUTE grants reintroduced by CREATE OR REPLACE on test-only secured RPCs.
revoke all on function public.get_delivery_quote(uuid,double precision,double precision)
  from public,anon;
grant execute on function public.get_delivery_quote(uuid,double precision,double precision)
  to authenticated;

-- These helper functions live in the private schema and are only for internal definer calls.
revoke all on function private.customer_catalog_product_prices(uuid)
  from public,anon,authenticated;
revoke all on function private.customer_catalog_products()
  from public,anon,authenticated;
revoke all on function private.customer_store_products()
  from public,anon,authenticated;
