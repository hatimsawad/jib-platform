create or replace view public.customer_catalog_products
with (security_invoker = true)
as
select
  p.id,
  p.import_store_id,
  p.product_name,
  p.category,
  case
    when p.price_source_status in ('public_listing','merchant_confirmed') then p.observed_price_mad
    else null::numeric(10,2)
  end as observed_price_mad,
  case
    when p.price_source_status in ('public_listing','merchant_confirmed') then p.jib_price_mad
    else null::numeric(10,2)
  end as jib_price_mad,
  p.price_source_status,
  case
    when p.image_rights_status = any (array['licensed'::text,'merchant_supplied'::text])
      and p.image_url ~ '^https?://'::text
    then p.image_url
    else null::text
  end as image_url
from public.catalog_import_products p
join public.catalog_import_stores s on s.id=p.import_store_id
where p.approval_status='approved_for_import'::text
  and s.approval_status='approved_for_import'::text;
