-- The staging tables are not public catalogue endpoints.
revoke all on public.catalog_import_batches from anon, public;
revoke all on public.catalog_import_stores from anon, public;
revoke all on public.catalog_import_products from anon, public;

grant select, insert, update on public.catalog_import_batches to authenticated;
grant select, insert, update on public.catalog_import_stores to authenticated;
grant select, insert, update on public.catalog_import_products to authenticated;
