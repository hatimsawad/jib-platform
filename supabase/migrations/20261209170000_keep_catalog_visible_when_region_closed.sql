-- Keep every approved catalog brand and its products visible to customers.
-- JIB catalog requests are routed to JIB Manager; this schema has no catalog_regions
-- table or region-level orderability flag. The real branch checkout is governed
-- separately by public.customer_store_branches and its server-side order RPC.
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
  true as is_orderable
from public.catalog_import_stores s
where s.approval_status = 'approved_for_import';

-- Never expose imported product images until JIB has verified written image-use
-- evidence. All approved products remain discoverable, with a safe UI placeholder
-- for images whose rights are still original_required.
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
    case
      when p.image_rights_status in ('licensed','merchant_supplied')
       and p.image_rights_evidence ~ '^https://[^[:space:]]+$'
       and p.image_rights_verified_at is not null
       and p.image_rights_verified_by is not null
       and p.image_url ~ '^https://[^[:space:]]+$'
      then p.image_url
      else null::text
    end
  from public.catalog_import_products p
  join public.catalog_import_stores s on s.id = p.import_store_id
  cross join lateral private.customer_catalog_product_prices(p.id) prices
  where p.approval_status = 'approved_for_import'
    and s.approval_status = 'approved_for_import'
$function$;
