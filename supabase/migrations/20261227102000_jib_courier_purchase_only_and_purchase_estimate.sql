-- JIB v2.0: courier_purchase is the only supported fulfillment model.
alter table public.stores alter column fulfillment_mode set default 'courier_purchase';
update public.stores set fulfillment_mode='courier_purchase' where fulfillment_mode<>'courier_purchase';
alter table public.stores drop constraint if exists stores_fulfillment_mode_check;
alter table public.stores add constraint stores_fulfillment_mode_check check (fulfillment_mode='courier_purchase');

alter table public.orders alter column fulfillment_mode_snapshot set default 'courier_purchase';
revoke all on function public.merchant_accept_order(uuid) from public,anon,authenticated;

-- Server-side validation: a merchant cannot accept or reject JIB orders.
CREATE OR REPLACE FUNCTION public.create_order(p_branch_id uuid, p_delivery_address text, p_customer_latitude double precision, p_customer_longitude double precision, p_expected_delivery_fee numeric, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_customer_phone text;
  v_branch public.store_branches%rowtype;
  v_store_mode text;
  v_product public.products%rowtype;
  v_price public.price_snapshots%rowtype;
  v_price_template public.product_price_templates%rowtype;
  v_price_override public.branch_price_overrides%rowtype;
  v_price_snapshot_id uuid;
  v_price_template_id uuid;
  v_branch_price_override_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_option_ids uuid[];
  v_option_count integer;
  v_distinct_option_count integer;
  v_valid_option_count integer;
  v_group record;
  v_selected_count integer;
  v_min_select integer;
  v_max_select integer;
  v_reference_price numeric(10,2);
  v_jib_addon numeric(10,2);
  v_customization_total numeric(10,2);
  v_unit_price numeric(10,2);
  v_customization_snapshot jsonb;
  v_subtotal numeric(10,2) := 0;
  v_delivery_fee numeric(10,2);
  v_total numeric(10,2);
  v_distance numeric(8,2);
  v_courier_fee numeric(10,2);
  v_order_id uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;

  select nullif(trim(p.phone),'') into v_customer_phone
  from public.profiles p
  where p.id = v_user;

  if v_customer_phone is null
     or length(v_customer_phone) < 8
     or translate(v_customer_phone,'+0123456789 ()-','') <> '' then
    raise exception 'CUSTOMER_PHONE_REQUIRED';
  end if;

  if length(trim(coalesce(p_delivery_address,''))) < 8 then
    raise exception 'DELIVERY_ADDRESS_REQUIRED';
  end if;

  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_DELIVERY_LOCATION_REQUIRED';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 50 then
    raise exception 'INVALID_ORDER_ITEMS';
  end if;

  select b.* into v_branch
  from public.store_branches b
  join public.stores s on s.id = b.store_id
  where b.id = p_branch_id
    and b.status = 'approved'
    and b.customer_visible is true
    and b.is_open = true
    and b.latitude is not null
    and b.longitude is not null
    and public.is_branch_open_now(b.id)
    and s.status = 'approved'
  for share of b;

  if not found then raise exception 'BRANCH_NOT_AVAILABLE'; end if;

  select s.fulfillment_mode into v_store_mode
  from public.stores s
  where s.id = v_branch.store_id
    and s.status = 'approved'
  for share;

  if not found then raise exception 'STORE_NOT_AVAILABLE'; end if;
  if v_store_mode <> 'courier_purchase' then raise exception 'COURIER_PURCHASE_ONLY'; end if;

  select ds.customer_delivery_fee_mad into v_delivery_fee
  from public.delivery_settings ds
  where ds.singleton = true
    and ds.delivery_fee_enabled = true;

  if not found then raise exception 'DELIVERY_PRICING_NOT_CONFIGURED'; end if;

  if p_expected_delivery_fee is null or p_expected_delivery_fee <> v_delivery_fee then
    raise exception 'DELIVERY_FEE_CHANGED';
  end if;

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);

  -- No courier rate is selected until JIB approves one of the pending compensation models.
  v_courier_fee := private.courier_fee_for_distance(v_distance);

  insert into public.orders(
    customer_id,customer_phone,store_id,branch_id,status,payment_method,payment_status,
    delivery_address,customer_latitude,customer_longitude,estimated_distance_km,
    subtotal_mad,delivery_fee_mad,total_mad,courier_fee_mad,fulfillment_mode_snapshot
  )
  values (
    v_user,v_customer_phone,v_branch.store_id,v_branch.id,'placed','cash_on_delivery','pending',
    trim(p_delivery_address),p_customer_latitude,p_customer_longitude,v_distance,
    0,v_delivery_fee,0,v_courier_fee,v_store_mode
  )
  returning id into v_order_id;

  for v_item in
    select value from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;

    if v_qty is null or v_qty < 1 or v_qty > 50 then
      raise exception 'INVALID_ITEM_QUANTITY';
    end if;

    select * into v_product
    from public.products p
    where p.id = v_product_id
      and p.store_id = v_branch.store_id
      and p.status = 'approved'
      and p.is_available = true
    for share;

    if not found then raise exception 'PRODUCT_NOT_APPROVED'; end if;
    if not exists(
      select 1 from public.product_option_groups g
      where g.product_id=v_product.id and g.is_active=true
    ) or exists(
      select 1 from public.product_option_groups g
      where g.product_id=v_product.id and g.is_active=true
        and not exists(select 1 from public.product_options o where o.group_id=g.id and o.is_active=true)
    ) then
      raise exception 'PRODUCT_CUSTOMIZATION_NOT_READY';
    end if;


    v_price_snapshot_id := null;
    v_price_template_id := null;
    v_branch_price_override_id := null;

    select * into v_price_override
    from public.branch_price_overrides o
    where o.product_id=v_product.id
      and o.branch_id=v_branch.id
      and o.verification_status='verified'
    for share;

    if found then
      v_reference_price := v_price_override.reference_price_mad;
      v_jib_addon := v_price_override.jib_addon_mad;
      v_branch_price_override_id := v_price_override.id;
    else
      select * into v_price_template
      from public.product_price_templates t
      where t.product_id=v_product.id
        and t.verification_status='verified'
      order by t.updated_at desc,t.created_at desc
      limit 1
      for share;

      if found then
        v_reference_price := v_price_template.reference_price_mad;
        v_jib_addon := v_price_template.jib_addon_mad;
        v_price_template_id := v_price_template.id;
      else
        select ps.* into v_price
        from public.price_snapshots ps
        where ps.product_id = v_product.id
          and ps.branch_id = v_branch.id
          and ps.verification_status = 'verified'
          and ps.price_kind = 'exact'
        order by ps.observed_at desc, ps.created_at desc
        limit 1
        for share;

        if not found then raise exception 'PRICE_NOT_VERIFIED'; end if;
        v_reference_price := v_price.reference_price_mad;
        v_jib_addon := v_price.jib_addon_mad;
        v_price_snapshot_id := v_price.id;
      end if;
    end if;

    if jsonb_typeof(coalesce(v_item->'option_ids','[]'::jsonb)) <> 'array' then
      raise exception 'INVALID_PRODUCT_OPTIONS';
    end if;

    select coalesce(array_agg(value::uuid),'{}'::uuid[])
      into v_option_ids
    from jsonb_array_elements_text(coalesce(v_item->'option_ids','[]'::jsonb));

    select count(*),count(distinct option_id)
      into v_option_count,v_distinct_option_count
    from unnest(v_option_ids) as selected(option_id);

    if v_option_count <> v_distinct_option_count then
      raise exception 'DUPLICATE_OPTION_SELECTION';
    end if;

    select count(*) into v_valid_option_count
    from unnest(v_option_ids) as selected(option_id)
    join public.product_options o on o.id = selected.option_id and o.is_active = true
    join public.product_option_groups g on g.id = o.group_id
      and g.product_id = v_product.id and g.is_active = true;

    if v_valid_option_count <> cardinality(v_option_ids) then
      raise exception 'INVALID_PRODUCT_OPTION';
    end if;

    for v_group in
      select g.id,g.title,g.is_required,g.min_select,g.max_select,g.selection_type
      from public.product_option_groups g
      where g.product_id = v_product.id and g.is_active = true
      order by g.display_order,g.created_at
    loop
      select count(*) into v_selected_count
      from public.product_options o
      where o.group_id = v_group.id
        and o.id = any(v_option_ids)
        and o.is_active = true;

      v_min_select := greatest(v_group.min_select,case when v_group.is_required then 1 else 0 end);
      v_max_select := case when v_group.selection_type = 'single' then 1 else v_group.max_select end;
      if v_selected_count < v_min_select or v_selected_count > v_max_select then
        raise exception 'INVALID_PRODUCT_OPTION_SELECTION';
      end if;
    end loop;

    select coalesce(sum(o.price_delta_mad),0)
      into v_customization_total
    from public.product_options o
    join public.product_option_groups g on g.id = o.group_id
    where o.id = any(v_option_ids)
      and o.is_active = true
      and g.product_id = v_product.id
      and g.is_active = true;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'group_id',g.id,
          'group_title',g.title,
          'option_id',o.id,
          'option_name',o.name,
          'price_delta_mad',o.price_delta_mad
        ) order by g.display_order,o.display_order
      ),
      '[]'::jsonb
    ) into v_customization_snapshot
    from public.product_options o
    join public.product_option_groups g on g.id = o.group_id
    where o.id = any(v_option_ids)
      and o.is_active = true
      and g.product_id = v_product.id
      and g.is_active = true;

    v_unit_price := v_reference_price + v_jib_addon + v_customization_total;

    insert into public.order_items(
      order_id,product_id,product_name_snapshot,unit_price_mad,
      reference_unit_price_mad,jib_addon_mad,quantity,line_total_mad,
      price_snapshot_id,price_template_id,branch_price_override_id,
      customization_total_mad,customization_snapshot
    )
    values (
      v_order_id,v_product.id,v_product.name,v_unit_price,
      v_reference_price,v_jib_addon,v_qty,v_unit_price*v_qty,
      v_price_snapshot_id,v_price_template_id,v_branch_price_override_id,
      v_customization_total,v_customization_snapshot
    );

    v_subtotal := v_subtotal + (v_unit_price * v_qty);
  end loop;

  if v_subtotal < 69 then raise exception 'MINIMUM_ORDER_NOT_MET'; end if;

  v_total := v_subtotal + v_delivery_fee;

  update public.orders
  set subtotal_mad = v_subtotal,
      total_mad = v_total
  where id = v_order_id;

  if v_store_mode = 'courier_purchase' then
    perform private.auto_dispatch_city(v_branch.city);
  end if;

  return v_order_id;
end;
$function$;

-- Courier flow no longer supports merchant hand-off states.
CREATE OR REPLACE FUNCTION public.courier_update_order_status(p_order_id uuid, p_next_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order public.orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_next_status not in ('arrived_at_store','shopping','picked_up','delivered','en_route') then
    raise exception 'INVALID_COURIER_STATUS';
  end if;

  select * into v_order
  from public.orders o
  where o.id=p_order_id
    and o.courier_id=(select auth.uid())
  for update;

  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;

  if v_order.fulfillment_mode_snapshot='courier_purchase'
     and v_order.status='assigned'
     and v_order.courier_accepted_at is not null
     and p_next_status='arrived_at_store' then
    update public.orders
    set status='arrived_at_store',
        courier_arrived_at=now()
    where id=p_order_id;

  elsif v_order.fulfillment_mode_snapshot='courier_purchase'
     and v_order.status='arrived_at_store'
     and p_next_status='shopping' then
    update public.orders
    set status='shopping'
    where id=p_order_id;

  elsif v_order.fulfillment_mode_snapshot='courier_purchase'
     and v_order.status='paid_at_cashier'
     and p_next_status='en_route'
     and v_order.cashier_paid_at is not null then
    update public.orders set status='en_route' where id=p_order_id;

  elsif v_order.fulfillment_mode_snapshot='courier_purchase'
     and v_order.status='en_route'
     and p_next_status='delivered' then
    update public.orders
    set status='delivered',
        delivered_at=now(),
        payment_status='collected'
    where id=p_order_id;

    insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
    values
      ((select auth.uid()),p_order_id,'delivery_fee_earned',v_order.courier_fee_mad,'مستحق التوصيل؛ لا يخصم منه مبلغ COD'),
      ((select auth.uid()),p_order_id,'cod_collected',v_order.total_mad,'نقدية COD المحصلة بعد تسوية فروقات الكاشير');

  else
    raise exception 'INVALID_ORDER_STATE_TRANSITION';
  end if;
end;
$function$;

-- The queue exposes the estimated amount payable at the cashier: store reference price
-- plus confirmed product options, excluding the JIB add-on and delivery fee.
CREATE OR REPLACE FUNCTION public.get_available_courier_orders()
 RETURNS TABLE(order_id uuid, store_name text, branch_name text, branch_address text, distance_to_branch_km numeric, estimated_distance_km numeric, purchase_total_mad numeric, delivery_fee_mad numeric, total_mad numeric, courier_fee_mad numeric, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_courier public.courier_profiles%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;

  select * into v_courier
  from public.courier_profiles cp
  where cp.user_id=(select auth.uid())
    and cp.is_approved=true
    and cp.is_online=true
    and cp.last_seen_at > now()-interval '60 seconds'
    and cp.current_latitude is not null
    and cp.current_longitude is not null;

  if not found then raise exception 'COURIER_NOT_ONLINE_OR_APPROVED'; end if;

  return query
  select
    o.id,
    s.name,
    b.name,
    b.address,
    round((
      6371*2*asin(least(1,sqrt(
        power(sin(radians((v_courier.current_latitude-b.latitude)/2)),2)+
        cos(radians(b.latitude))*cos(radians(v_courier.current_latitude))*
        power(sin(radians((v_courier.current_longitude-b.longitude)/2)),2)
      )))
    )::numeric,2),
    o.estimated_distance_km,
    coalesce((
      select sum(
        (coalesce(oi.cashier_unit_price_mad,oi.reference_unit_price_mad+coalesce(oi.customization_total_mad,0)))
        * oi.quantity
      )
      from public.order_items oi where oi.order_id=o.id
    ),o.subtotal_mad),
    o.delivery_fee_mad,
    o.total_mad,
    o.courier_fee_mad,
    o.created_at
  from public.orders o
  join public.stores s on s.id=o.store_id
  join public.store_branches b on b.id=o.branch_id
  where o.status='placed'
    and o.courier_id is null
    and o.fulfillment_mode_snapshot='courier_purchase'
    and b.status='approved'
    and b.is_open=true
    and lower(trim(coalesce(b.city,'')))=lower(trim(coalesce(v_courier.city,'')))
    and o.last_unaccepted_courier_id is distinct from v_courier.user_id
  order by o.created_at
  limit 50;
end;
$function$;
