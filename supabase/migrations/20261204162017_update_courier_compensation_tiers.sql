-- Update courier compensation to the user's approved JIB tiers.
-- Distance currently uses the existing Haversine straight-line estimate.
-- Replace with road distance only after a routing provider is integrated and verified.
create or replace function public.create_order(
  p_branch_id uuid,
  p_delivery_address text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_expected_delivery_fee numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_customer_phone text;
  v_branch public.store_branches%rowtype;
  v_product public.products%rowtype;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_subtotal numeric(10,2) := 0;
  v_delivery_fee numeric(10,2);
  v_total numeric(10,2);
  v_distance numeric(8,2);
  v_courier_fee numeric(10,2);
  v_order_id uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select nullif(trim(p.phone),'') into v_customer_phone
  from public.profiles p where p.id=v_user;
  if v_customer_phone is null or length(v_customer_phone)<8
     or translate(v_customer_phone,'+0123456789 ()-','')<>'' then
    raise exception 'CUSTOMER_PHONE_REQUIRED';
  end if;
  if length(trim(coalesce(p_delivery_address,''))) < 8 then raise exception 'DELIVERY_ADDRESS_REQUIRED'; end if;
  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_DELIVERY_LOCATION_REQUIRED';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'INVALID_ORDER_ITEMS';
  end if;
  select b.* into v_branch
  from public.store_branches b
  join public.stores s on s.id = b.store_id
  where b.id = p_branch_id and b.status = 'approved' and b.is_open = true
    and s.status = 'approved'
  for share of b, s;
  if not found then raise exception 'BRANCH_NOT_AVAILABLE'; end if;

  select customer_delivery_fee_mad into v_delivery_fee
  from public.delivery_settings
  where singleton = true and delivery_fee_enabled = true;
  if not found then raise exception 'DELIVERY_PRICING_NOT_CONFIGURED'; end if;
  if p_expected_delivery_fee is null or p_expected_delivery_fee<>v_delivery_fee then
    raise exception 'DELIVERY_FEE_CHANGED';
  end if;

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);
  v_courier_fee := case
    when v_distance <= 6 then 10
    when v_distance <= 11 then 20
    when v_distance <= 15 then 25
    else 30
  end;

  insert into public.orders(
    customer_id,customer_phone,store_id,branch_id,status,payment_method,payment_status,
    delivery_address,customer_latitude,customer_longitude,estimated_distance_km,
    subtotal_mad,delivery_fee_mad,total_mad,courier_fee_mad
  ) values (
    v_user,v_customer_phone,v_branch.store_id,v_branch.id,'placed','cash_on_delivery','pending',
    trim(p_delivery_address),p_customer_latitude,p_customer_longitude,v_distance,
    0,v_delivery_fee,0,v_courier_fee
  ) returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 50 then raise exception 'INVALID_ITEM_QUANTITY'; end if;
    select * into v_product from public.products p
    where p.id = v_product_id and p.store_id = v_branch.store_id
      and p.status = 'approved' and p.is_available = true
    for share;
    if not found then raise exception 'PRODUCT_NOT_AVAILABLE'; end if;
    if v_item->>'expected_price_mad' is null
      or (v_item->>'expected_price_mad')::numeric<>v_product.price_mad then
      raise exception 'PRICE_CHANGED';
    end if;
    insert into public.order_items(order_id,product_id,product_name_snapshot,unit_price_mad,quantity,line_total_mad)
    values (v_order_id,v_product.id,v_product.name,v_product.price_mad,v_qty,v_product.price_mad*v_qty);
    v_subtotal := v_subtotal + (v_product.price_mad*v_qty);
  end loop;

  v_total := v_subtotal + v_delivery_fee;
  update public.orders set subtotal_mad=v_subtotal,total_mad=v_total where id=v_order_id;
  return v_order_id;
end;
$function$;
