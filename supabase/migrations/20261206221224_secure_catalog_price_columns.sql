create or replace function public.customer_catalog_product_prices(p_product_id uuid)
returns table(observed_price_mad numeric, jib_price_mad numeric)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    case when p.price_source_status in ('public_listing','merchant_confirmed')
      then p.observed_price_mad else null::numeric end,
    case when p.price_source_status in ('public_listing','merchant_confirmed')
      then p.jib_price_mad else null::numeric end
  from public.catalog_import_products p
  join public.catalog_import_stores s on s.id=p.import_store_id
  where p.id=p_product_id
    and p.approval_status='approved_for_import'
    and s.approval_status='approved_for_import'
$function$;

revoke all on function public.customer_catalog_product_prices(uuid) from public;
grant execute on function public.customer_catalog_product_prices(uuid) to anon,authenticated;

revoke select (observed_price_mad,jib_price_mad)
  on table public.catalog_import_products from anon;

drop policy if exists catalog_import_products_authenticated_read
  on public.catalog_import_products;
create policy catalog_import_products_authenticated_read
  on public.catalog_import_products
  for select to authenticated
  using ((select private.is_admin()));

create or replace view public.customer_catalog_products
with (security_invoker = true)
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
      and p.image_url ~ '^https?://'::text
    then p.image_url
    else null::text
  end as image_url
from public.catalog_import_products p
join public.catalog_import_stores s on s.id=p.import_store_id
cross join lateral public.customer_catalog_product_prices(p.id) prices
where p.approval_status='approved_for_import'::text
  and s.approval_status='approved_for_import'::text;
