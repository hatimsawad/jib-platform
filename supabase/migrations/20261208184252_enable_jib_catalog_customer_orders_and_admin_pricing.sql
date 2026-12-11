create or replace function public.create_catalog_order(
  p_customer_phone text,p_delivery_address text,p_delivery_city text,p_customer_note text,p_items jsonb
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
  v_subtotal numeric(10,2):=0;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_customer_phone,'')))<8 or translate(p_customer_phone,'+0123456789 ()-','')<>'' then raise exception 'CUSTOMER_PHONE_REQUIRED'; end if;
  if length(trim(coalesce(p_delivery_address,'')))<8 then raise exception 'DELIVERY_ADDRESS_REQUIRED'; end if;
  if length(trim(coalesce(p_delivery_city,'')))<2 then raise exception 'DELIVERY_CITY_REQUIRED'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then raise exception 'INVALID_ORDER_ITEMS'; end if;
  insert into public.catalog_orders(customer_id,customer_phone,delivery_address,delivery_city,customer_note)
  values(v_user,trim(p_customer_phone),trim(p_delivery_address),trim(p_delivery_city),nullif(trim(coalesce(p_customer_note,'')),''))
  returning id into v_order_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty<1 or v_qty>50 then raise exception 'INVALID_ITEM_QUANTITY'; end if;
    select * into v_product from public.catalog_import_products p
    where p.id=(v_item->>'product_id')::uuid and p.approval_status='approved_for_import'
      and ((p.price_source_status in ('public_listing','merchant_confirmed') and coalesce(p.jib_price_mad,p.observed_price_mad) is not null)
        or (p.price_source_status='not_public' and p.jib_price_mad is not null))
    for share;
    if not found then raise exception 'CATALOG_PRODUCT_NOT_ORDERABLE'; end if;
    select * into v_store from public.catalog_import_stores s
    where s.id=v_product.import_store_id and s.approval_status='approved_for_import'
      and s.external_key not like 'branch:%'
    for share;
    if not found then raise exception 'CATALOG_STORE_NOT_AVAILABLE'; end if;
    if exists(select 1 from public.catalog_order_items oi join public.catalog_import_products p on p.id=oi.import_product_id where oi.order_id=v_order_id and p.import_store_id<>v_product.import_store_id) then
      raise exception 'ONE_BRAND_PER_ORDER';
    end if;
    v_unit_price := coalesce(v_product.jib_price_mad,v_product.observed_price_mad);
    if v_unit_price is null or v_unit_price<=0 then raise exception 'CATALOG_PRODUCT_NOT_ORDERABLE'; end if;
    insert into public.catalog_order_items(order_id,import_product_id,store_name_snapshot,product_name_snapshot,unit_price_mad,quantity,line_total_mad)
    values(v_order_id,v_product.id,v_store.store_name,v_product.product_name,v_unit_price,v_qty,v_unit_price*v_qty);
    v_subtotal:=v_subtotal+(v_unit_price*v_qty);
  end loop;
  update public.catalog_orders set subtotal_mad=v_subtotal where id=v_order_id;
  return v_order_id;
end;
$function$;
revoke all on function public.create_catalog_order(text,text,text,text,jsonb) from public,anon;
grant execute on function public.create_catalog_order(text,text,text,text,jsonb) to authenticated;
revoke all on function public.admin_update_catalog_order_status(uuid,text,text) from public,anon;
grant execute on function public.admin_update_catalog_order_status(uuid,text,text) to authenticated;
create or replace function public.admin_update_catalog_order_item_price(p_item_id uuid,p_unit_price_mad numeric)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_order_id uuid;
  v_status text;
begin
  if not (select private.is_admin()) then raise exception 'ADMIN_REQUIRED'; end if;
  if p_unit_price_mad is null or p_unit_price_mad<=0 or p_unit_price_mad>100000 then raise exception 'INVALID_CATALOG_ORDER_PRICE'; end if;
  select oi.order_id,o.status into v_order_id,v_status
  from public.catalog_order_items oi join public.catalog_orders o on o.id=oi.order_id
  where oi.id=p_item_id for update of oi,o;
  if not found then raise exception 'CATALOG_ORDER_ITEM_NOT_AVAILABLE'; end if;
  if v_status in ('delivered','cancelled') then raise exception 'CATALOG_ORDER_CLOSED'; end if;
  update public.catalog_order_items set unit_price_mad=round(p_unit_price_mad,2),line_total_mad=round(p_unit_price_mad,2)*quantity where id=p_item_id;
  update public.catalog_orders o set subtotal_mad=(select coalesce(sum(oi.line_total_mad),0) from public.catalog_order_items oi where oi.order_id=v_order_id),
    updated_at=now(),managed_by=(select auth.uid()) where o.id=v_order_id;
end;
$function$;

revoke all on function public.admin_update_catalog_order_item_price(uuid,numeric) from public,anon;
grant execute on function public.admin_update_catalog_order_item_price(uuid,numeric) to authenticated;
