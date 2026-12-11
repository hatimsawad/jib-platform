
create or replace function private.customer_store_products()
returns table(
  id uuid,
  store_id uuid,
  name text,
  description text,
  category text,
  price_mad numeric,
  image_url text,
  status text,
  is_available boolean,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    p.id,p.store_id,p.name,p.description,p.category,p.price_mad,
    case
      when p.image_rights_status in ('merchant_supplied','licensed')
        and p.image_rights_evidence is not null
        and p.image_rights_verified_at is not null
        and p.image_rights_verified_by is not null
        and p.image_url ~ '^https://'::text
      then p.image_url else null::text
    end,
    p.status,p.is_available,p.created_at,p.updated_at
  from public.products p
  join public.stores s on s.id=p.store_id
  where p.status='approved' and p.is_available=true and s.status='approved'
$function$;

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
set search_path = ''
as $function$
  select
    p.id,p.import_store_id,p.product_name,p.category,
    prices.observed_price_mad,
    prices.jib_price_mad,
    p.price_source_status,
    case
      when p.image_rights_status = any (array['licensed'::text,'merchant_supplied'::text])
        and p.image_rights_evidence is not null
        and p.image_rights_verified_at is not null
        and p.image_rights_verified_by is not null
        and p.image_url ~ '^https://'::text
      then p.image_url else null::text
    end
  from public.catalog_import_products p
  join public.catalog_import_stores s on s.id=p.import_store_id
  cross join lateral private.customer_catalog_product_prices(p.id) prices
  where p.approval_status='approved_for_import' and s.approval_status='approved_for_import'
$function$;

revoke all on function private.customer_store_products() from public;
revoke all on function private.customer_catalog_products() from public;
grant usage on schema private to anon, authenticated;
grant execute on function private.customer_store_products() to anon, authenticated;
grant execute on function private.customer_catalog_products() to anon, authenticated;

create or replace view public.customer_store_products
with (security_invoker = true, security_barrier = true)
as
select
  id,store_id,name,description,category,price_mad::numeric(10,2) as price_mad,
  image_url,status,is_available,created_at,updated_at
from private.customer_store_products();

create or replace view public.customer_catalog_products
with (security_invoker = true, security_barrier = true)
as
select
  id,import_store_id,product_name,category,
  observed_price_mad::numeric(10,2) as observed_price_mad,
  jib_price_mad::numeric(10,2) as jib_price_mad,
  price_source_status,image_url
from private.customer_catalog_products();

revoke all on public.customer_store_products from public;
revoke all on public.customer_catalog_products from public;
grant select on public.customer_store_products to anon, authenticated;
grant select on public.customer_catalog_products to anon, authenticated;

create index if not exists products_image_rights_verified_by_idx
  on public.products(image_rights_verified_by)
  where image_rights_verified_by is not null;
create index if not exists catalog_import_products_image_rights_verified_by_idx
  on public.catalog_import_products(image_rights_verified_by)
  where image_rights_verified_by is not null;
