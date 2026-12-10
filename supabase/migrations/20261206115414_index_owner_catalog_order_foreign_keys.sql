
create index if not exists catalog_order_items_import_product_idx on public.catalog_order_items(import_product_id);
create index if not exists catalog_orders_managed_by_idx on public.catalog_orders(managed_by) where managed_by is not null;
