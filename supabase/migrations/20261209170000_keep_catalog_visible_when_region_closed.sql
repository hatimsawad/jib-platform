-- Keep every approved catalog brand and its products visible to customers.
-- Region availability controls ordering only; it must never erase directory listings.
create or replace view public.customer_catalog_stores as
select
  s.id,
  s.store_name,
  s.category,
  s.city,
  s.area,
  s.coverage_status,
  case when s.external_key like 'branch:%' then 'branch_listing'::text
       else 'brand_listing'::text end as listing_type,
  s.partnership_status,
  coalesce(r.is_active and r.service_enabled, false) as is_orderable
from public.catalog_import_stores s
left join public.catalog_regions r on r.id = s.region_id
where s.approval_status = 'approved_for_import';

-- Products remain visible even when their source region is paused.
-- The seven-argument order RPC continues to enforce region availability server-side.
create or replace function private.customer_catalog_products()
returns table(
  id uuid,
  import_store_id uuid,
  product_name text,
  category text,
  observed_price_mad numeric,
  jib_price_mad numeric,
  price_source_status text,
  image_url text
)
language sql
stable
security definer
set search_path to ''
as $function$
  select
    p.id,
    p.import_store_id,
    p.product_name,
    p.category,
    prices.observed_price_mad,
    prices.jib_price_mad,
    p.price_source_status,
    case when p.image_url ~ '^https://'::text then p.image_url else null::text end
  from public.catalog_import_products p
  join public.catalog_import_stores s on s.id = p.import_store_id
  cross join lateral private.customer_catalog_product_prices(p.id) prices
  where p.approval_status = 'approved_for_import'
    and s.approval_status = 'approved_for_import'
$function$;
