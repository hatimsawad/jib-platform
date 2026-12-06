-- Idempotent re-application of the directory exposure migration.
create or replace view public.customer_catalog_stores
with (security_invoker = true, security_barrier = true)
as
select
  s.id,
  s.store_name,
  s.category,
  s.city,
  s.area,
  s.coverage_status,
  case when s.external_key like 'branch:%' then 'branch_listing' else 'brand_listing' end as listing_type
from public.catalog_import_stores s
where s.approval_status = 'approved_for_import'
  and s.partnership_status = 'authorized';

create or replace view public.customer_catalog_products
with (security_invoker = true, security_barrier = true)
as
select
  p.id,
  p.import_store_id,
  p.product_name,
  p.category,
  p.observed_price_mad,
  p.jib_price_mad,
  p.price_source_status
from public.catalog_import_products p
join public.catalog_import_stores s on s.id = p.import_store_id
where p.approval_status = 'approved_for_import'
  and s.approval_status = 'approved_for_import'
  and s.partnership_status = 'authorized';

grant select (id, store_name, category, city, area, coverage_status, external_key, approval_status, partnership_status)
  on table public.catalog_import_stores to anon;

grant select (id, import_store_id, product_name, category, observed_price_mad, jib_price_mad, price_source_status, approval_status)
  on table public.catalog_import_products to anon;

grant select (id, store_id, name, city, status, is_open, hours_mode, timezone, opening_hours, availability_override)
  on table public.store_branches to anon;

grant select (id, status)
  on table public.stores to anon;

grant select (id, store_id, name, description, category, price_mad, image_url, status, is_available)
  on table public.products to anon;

grant select (singleton, customer_delivery_fee_mad, delivery_fee_enabled)
  on table public.delivery_settings to anon;
