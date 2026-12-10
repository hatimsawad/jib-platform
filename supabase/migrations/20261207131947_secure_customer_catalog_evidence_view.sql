
create or replace view public.customer_catalog_products
with (security_barrier = true)
as
select
  p.id,
  p.import_store_id,
  p.product_name,
  p.category,
  prices.observed_price_mad::numeric(10,2) as observed_price_mad,
  prices.jib_price_mad::numeric(10,2) as jib_price_mad,
  p.price_source_status,
  case
    when p.image_rights_status = any (array['licensed'::text,'merchant_supplied'::text])
      and p.image_rights_evidence is not null
      and p.image_rights_verified_at is not null
      and p.image_rights_verified_by is not null
      and p.image_url ~ '^https?://'::text
    then p.image_url
    else null::text
  end as image_url
from public.catalog_import_products p
join public.catalog_import_stores s on s.id=p.import_store_id
cross join lateral private.customer_catalog_product_prices(p.id) prices
where p.approval_status='approved_for_import'
  and s.approval_status='approved_for_import';

revoke all on public.customer_catalog_products from public;
grant select on public.customer_catalog_products to anon, authenticated;
