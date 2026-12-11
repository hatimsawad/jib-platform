-- Enforce region availability for customer directory reads and catalog order creation.
-- A region must be both active and service-enabled to appear or accept orders.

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
  s.partnership_status
from public.catalog_import_stores s
join public.catalog_regions r on r.id = s.region_id
where s.approval_status = 'approved_for_import'
  and r.is_active = true
  and r.service_enabled = true;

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
  join public.catalog_regions r on r.id = s.region_id
    and r.is_active = true
    and r.service_enabled = true
  cross join lateral private.customer_catalog_product_prices(p.id) prices
  where p.approval_status = 'approved_for_import'
    and s.approval_status = 'approved_for_import'
$function$;

-- Keep the old signature as a safe failure path for older clients.
create or replace function public.create_catalog_order(
  p_customer_phone text,
  p_delivery_address text,
  p_delivery_city text,
  p_customer_note text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
begin
  raise exception 'CUSTOMER_LOCATION_REQUIRED';
end;
$function$;

revoke all on function public.create_catalog_order(text,text,text,text,jsonb)
  from public, anon, authenticated;

-- The GPS-aware RPC also validates region availability on the server.
create or replace function public.create_catalog_order(
  p_customer_phone text,
  p_delivery_address text,
  p_delivery_city text,
  p_customer_note text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_order_id uuid;
  v_item jsonb;
  v_product public.catalog_import_products%rowtype;
  v_store public.catalog_import_stores%rowtype;
  v_qty integer;
  v_unit_price numeric(10,2);
  v_subtotal numeric(10,2) := 0;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'CUSTOMER_LOCATION_REQUIRED';
  end if;
  if length(trim(coalesce(p_customer_phone,''))) < 8
     or translate(p_customer_phone,'+0123456789 ()-','') <> '' then
    raise exception 'CUSTOMER_PHONE_REQUIRED';
  end if;
  if length(trim(coalesce(p_delivery_address,''))) < 8 then raise exception 'DELIVERY_ADDRESS_REQUIRED'; end if;
  if length(trim(coalesce(p_delivery_city,''))) < 2 then raise exception 'DELIVERY_CITY_REQUIRED'; end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 50 then
    raise exception 'INVALID_ORDER_ITEMS';
  end if;

  insert into public.catalog_orders(
    customer_id, customer_phone, delivery_address, delivery_city, customer_note,
    customer_latitude, customer_longitude
  )
  values(
    v_user, trim(p_customer_phone), trim(p_delivery_address), trim(p_delivery_city),
    nullif(trim(coalesce(p_customer_note,'')), ''),
    p_customer_latitude, p_customer_longitude
  )
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 50 then raise exception 'INVALID_ITEM_QUANTITY'; end if;

    select * into v_product
    from public.catalog_import_products p
    where p.id = (v_item->>'product_id')::uuid
      and p.approval_status = 'approved_for_import'
      and (
        (p.price_source_status in ('public_listing','merchant_confirmed')
          and coalesce(p.jib_price_mad,p.observed_price_mad) is not null)
        or (p.price_source_status = 'not_public' and p.jib_price_mad is not null)
      )
    for share;
    if not found then raise exception 'CATALOG_PRODUCT_NOT_ORDERABLE'; end if;

    select s.* into v_store
    from public.catalog_import_stores s
    join public.catalog_regions r on r.id = s.region_id
    where s.id = v_product.import_store_id
      and s.approval_status = 'approved_for_import'
      and r.is_active = true
      and r.service_enabled = true
    for share of s, r;
    if not found then raise exception 'CATALOG_REGION_UNAVAILABLE'; end if;

    if exists(
      select 1 from public.catalog_order_items oi
      where oi.order_id = v_order_id
        and oi.store_name_snapshot <> v_store.store_name
    ) then
      raise exception 'ONE_BRAND_PER_ORDER';
    end if;

    v_unit_price := coalesce(v_product.jib_price_mad,v_product.observed_price_mad);
    if v_unit_price is null or v_unit_price <= 0 then raise exception 'CATALOG_PRODUCT_NOT_ORDERABLE'; end if;

    insert into public.catalog_order_items(
      order_id, import_product_id, store_name_snapshot, product_name_snapshot,
      unit_price_mad, quantity, line_total_mad
    )
    values(
      v_order_id, v_product.id, v_store.store_name, v_product.product_name,
      v_unit_price, v_qty, v_unit_price * v_qty
    );
    v_subtotal := v_subtotal + (v_unit_price * v_qty);
  end loop;

  update public.catalog_orders
  set subtotal_mad = v_subtotal
  where id = v_order_id;

  return v_order_id;
end;
$function$;

revoke all on function public.create_catalog_order(
  text,text,text,text,double precision,double precision,jsonb
) from public, anon;
grant execute on function public.create_catalog_order(
  text,text,text,text,double precision,double precision,jsonb
) to authenticated;
