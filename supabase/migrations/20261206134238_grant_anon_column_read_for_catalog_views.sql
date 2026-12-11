grant select (id, store_name, category, approval_status, partnership_status, external_key)
  on table public.catalog_import_stores to anon;

grant select (id, import_store_id, product_name, category, observed_price_mad, jib_price_mad, price_source_status, approval_status)
  on table public.catalog_import_products to anon;
