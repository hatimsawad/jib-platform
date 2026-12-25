-- JIB v2.1 operating model: direct courier purchase, cashier price decisions and receipts.
-- Preview branch migration only. Do not apply to production without a separate written approval.
begin;

alter table public.stores
  add column if not exists fulfillment_mode text not null default 'courier_purchase'
  check (fulfillment_mode in ('courier_purchase','merchant_accept'));

alter table public.orders
  add column if not exists fulfillment_mode_snapshot text not null default 'courier_purchase'
    check (fulfillment_mode_snapshot in ('courier_purchase','merchant_accept')),
  add column if not exists customer_credit_mad numeric(10,2) not null default 0
    check (customer_credit_mad >= 0),
  add column if not exists customer_surcharge_mad numeric(10,2) not null default 0
    check (customer_surcharge_mad >= 0);

-- Preserve the operating mode of historical in-flight merchant-accept orders.
-- New orders still default to courier_purchase.
update public.orders
set fulfillment_mode_snapshot = 'merchant_accept'
where status in ('accepted','assigned','picked_up')
   or merchant_accepted_at is not null
   or picked_up_at is not null;

alter table public.order_items
  add column if not exists cashier_unit_price_mad numeric(10,2)
    check (cashier_unit_price_mad is null or cashier_unit_price_mad > 0),
  add column if not exists cancelled_at timestamptz;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (
  status in (
    'placed','shopping','paid_at_cashier','en_route','delivered',
    'awaiting_customer_decision','cancelled','refunded',
    -- Backward compatibility for existing merchant-accept orders.
    'accepted','assigned','picked_up'
  )
);

-- Dispatch a courier-purchase order as soon as it is created or a courier comes online.
-- merchant_accept remains an explicit per-store alternative and keeps its legacy flow.
create or replace function private.auto_dispatch_city(p_city text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_courier uuid;
  v_count integer := 0;
begin
  for v_order in
    select o.id, o.branch_id, b.latitude, b.longitude, s.fulfillment_mode, o.fulfillment_mode_snapshot
    from public.orders o
    join public.store_branches b on b.id = o.branch_id
    join public.stores s on s.id = o.store_id
    where b.city = p_city
      and o.courier_id is null
      and (
        (s.fulfillment_mode = 'courier_purchase' and o.status = 'placed')
        or
        (o.fulfillment_mode_snapshot = 'merchant_accept' and o.status = 'accepted')
      )
    order by o.created_at
    for update of o skip locked
  loop
    v_courier := null;

    select cp.user_id into v_courier
    from public.courier_profiles cp
    where cp.city = p_city
      and cp.is_approved = true
      and cp.is_online = true
      and cp.last_seen_at > now() - interval '60 seconds'
      and cp.current_latitude is not null
      and cp.current_longitude is not null
      and not exists (
        select 1
        from public.orders active
        where active.courier_id = cp.user_id
          and active.status in (
            'assigned','picked_up','shopping','paid_at_cashier',
            'en_route','awaiting_customer_decision'
          )
      )
    order by
      (6371 * 2 * asin(least(1,sqrt(
        power(sin(radians((cp.current_latitude-v_order.latitude)/2)),2) +
        cos(radians(v_order.latitude))*cos(radians(cp.current_latitude))*
        power(sin(radians((cp.current_longitude-v_order.longitude)/2)),2)
      )))) asc
    limit 1
    for update of cp skip locked;

    if v_courier is not null then
      update public.orders
      set courier_id = v_courier,
          status = case
            when v_order.fulfillment_mode_snapshot = 'courier_purchase' then 'shopping'
            else 'assigned'
          end,
          courier_assigned_at = now()
      where id = v_order.id
        and courier_id is null
        and (
          (v_order.fulfillment_mode = 'courier_purchase' and status = 'placed')
          or (v_order.fulfillment_mode_snapshot = 'merchant_accept' and status = 'accepted')
        );
      if found then
        v_count := v_count + 1;
      end if;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function private.auto_dispatch_city(text) from public, anon, authenticated;

-- Retry automatic dispatch when an approved courier comes online and has a GPS fix.
create or replace function private.dispatch_pending_orders_after_courier_online()
returns trigger
language plpgsql
security definer
set search_path = ''
as $dispatch$
begin
  if new.is_online = true
     and new.is_approved = true
     and new.current_latitude is not null
     and new.current_longitude is not null
     and (old.is_online is distinct from true
          or old.current_latitude is null
          or old.current_longitude is null) then
    perform private.auto_dispatch_city(new.city);
  end if;
  return new;
end;
$dispatch$;

revoke all on function private.dispatch_pending_orders_after_courier_online()
  from public, anon, authenticated;

drop trigger if exists courier_profiles_dispatch_after_online on public.courier_profiles;
create trigger courier_profiles_dispatch_after_online
after update of is_online, current_latitude, current_longitude
on public.courier_profiles
for each row
when (new.is_online = true)
execute function private.dispatch_pending_orders_after_courier_online();


-- Rebuild create_order against the real JIB schema.
-- Product approval and price integrity remain mandatory; temporary availability is not a blocker.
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
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_customer_phone text;
  v_branch public.store_branches%rowtype;
  v_store_mode text;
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
    and b.is_open = true
    and s.status = 'approved'
  for share of b;

  if not found then raise exception 'BRANCH_NOT_AVAILABLE'; end if;

  select s.fulfillment_mode into v_store_mode
  from public.stores s
  where s.id = v_branch.store_id
    and s.status = 'approved'
  for share;

  if not found then raise exception 'STORE_NOT_AVAILABLE'; end if;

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

  v_courier_fee := case
    when v_distance <= 5 then 10
    when v_distance <= 13 then 20
    else 25
  end;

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
    for share;

    if not found then raise exception 'PRODUCT_NOT_APPROVED'; end if;

    if v_item->>'expected_price_mad' is null
       or (v_item->>'expected_price_mad')::numeric <> v_product.price_mad then
      raise exception 'PRICE_CHANGED';
    end if;

    insert into public.order_items(
      order_id,product_id,product_name_snapshot,unit_price_mad,
      reference_unit_price_mad,quantity,line_total_mad
    )
    values (
      v_order_id,v_product.id,v_product.name,v_product.price_mad,
      v_product.price_mad,v_qty,v_product.price_mad*v_qty
    );

    v_subtotal := v_subtotal + (v_product.price_mad * v_qty);
  end loop;

  if v_subtotal < 69 then raise exception 'MINIMUM_ORDER_NOT_MET'; end if;

  v_total := v_subtotal + v_delivery_fee;

  update public.orders
  set subtotal_mad = v_subtotal,
      total_mad = v_total
  where id = v_order_id;

  if v_store_mode = 'courier_purchase' then
    -- No merchant acceptance or calls/messages to the branch.
    perform private.auto_dispatch_city(v_branch.city);
  end if;

  return v_order_id;
end;
$$;

revoke all on function public.create_order(uuid,text,double precision,double precision,numeric,jsonb)
  from public, anon;
grant execute on function public.create_order(uuid,text,double precision,double precision,numeric,jsonb)
  to authenticated;

-- Merchant acceptance is available only for stores explicitly configured for that mode.
create or replace function public.merchant_accept_order(p_order_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_city text;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;

  select b.city into v_city
  from public.orders o
  join public.store_branches b on b.id = o.branch_id
  join public.stores s on s.id = o.store_id
  where o.id = p_order_id
    and private.is_store_member(o.store_id)
    and s.fulfillment_mode = 'merchant_accept'
    and o.fulfillment_mode_snapshot = 'merchant_accept'
    and o.status = 'placed'
  for update of o;

  if not found then raise exception 'ORDER_NOT_AVAILABLE_TO_MERCHANT'; end if;

  update public.orders
  set status = 'accepted',
      merchant_accepted_at = now()
  where id = p_order_id
    and status = 'placed';

  perform private.auto_dispatch_city(v_city);
  return (select o.status from public.orders o where o.id = p_order_id);
end;
$$;

revoke all on function public.merchant_accept_order(uuid) from public, anon;
grant execute on function public.merchant_accept_order(uuid) to authenticated;

-- Record the cashier's per-unit price. An out-of-policy increase blocks purchase
-- until the customer explicitly accepts it or cancels/replaces the item.
create or replace function public.handle_cashier_delta(
  p_order_id uuid,
  p_item_id uuid,
  p_cashier_price numeric
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item public.order_items%rowtype;
  v_difference numeric(10,2);
  v_percent numeric(10,4);
  v_reason text;
  v_decision text;
  v_adjustment_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_cashier_price is null or p_cashier_price <= 0 then
    raise exception 'INVALID_CASHIER_PRICE';
  end if;

  select * into v_order
  from public.orders o
  where o.id = p_order_id
    and o.courier_id = (select auth.uid())
    and o.fulfillment_mode_snapshot = 'courier_purchase'
  for update;

  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;
  if v_order.status not in ('shopping','awaiting_customer_decision') then
    raise exception 'INVALID_ORDER_STATE_TRANSITION';
  end if;

  select * into v_item
  from public.order_items oi
  where oi.id = p_item_id
    and oi.order_id = p_order_id
    and oi.cancelled_at is null
  for update;

  if not found then raise exception 'ORDER_ITEM_NOT_FOUND'; end if;

  v_difference := round(p_cashier_price - v_item.unit_price_mad,2);
  v_percent := case
    when v_item.unit_price_mad > 0
      then abs(v_difference) * 100 / v_item.unit_price_mad
    else 0
  end;

  if v_difference < 0 then
    if abs(v_difference) > 1 then
      v_reason := 'cashier_lower_gt_1';
    else
      v_reason := 'cashier_lower_le_1';
    end if;
    -- Any lower cashier price is credited in full; no arbitrary minimum threshold.
    v_decision := 'refund_or_credit';
  elsif v_difference = 0 then
    v_reason := 'cashier_higher_within_limits';
    v_decision := 'not_required';
  else
    -- Any increase requires the customer's explicit approval before purchase.
    v_reason := 'cashier_higher_over_limit';
    v_decision := 'pending';
  end if;

  update public.order_items
  set cashier_unit_price_mad = p_cashier_price
  where id = p_item_id;

  select oa.id into v_adjustment_id
  from public.order_adjustments oa
  where oa.order_id = p_order_id
    and oa.order_item_id = p_item_id
  order by oa.created_at desc
  limit 1
  for update;

  if v_adjustment_id is null then
    insert into public.order_adjustments(
      order_id,order_item_id,reason,jib_unit_price_mad,cashier_unit_price_mad,
      difference_per_unit_mad,quantity,line_difference_mad,customer_decision,
      created_by
    )
    values (
      p_order_id,p_item_id,v_reason,v_item.unit_price_mad,p_cashier_price,
      v_difference,v_item.quantity,abs(v_difference)*v_item.quantity,v_decision,
      (select auth.uid())
    );
  else
    update public.order_adjustments
    set reason = v_reason,
        jib_unit_price_mad = v_item.unit_price_mad,
        cashier_unit_price_mad = p_cashier_price,
        difference_per_unit_mad = v_difference,
        quantity = v_item.quantity,
        line_difference_mad = abs(v_difference)*v_item.quantity,
        customer_decision = v_decision,
        customer_decision_note = null,
        decided_at = null,
        decided_by = null,
        updated_at = now()
    where id = v_adjustment_id;
  end if;

  if v_decision = 'pending' then
    update public.orders
    set status = 'awaiting_customer_decision',
        customer_decision_required = true
    where id = p_order_id;
  end if;

  return case
    when v_decision = 'pending' then 'pending_customer'
    when v_decision = 'jib_absorbs' then 'auto_absorbed'
    when v_decision = 'refund_or_credit' then 'auto_refunded'
    when v_decision = 'keep_minor_difference' then 'auto_absorbed'
    else 'no_adjustment'
  end;
end;
$$;

revoke all on function public.handle_cashier_delta(uuid,uuid,numeric) from public, anon;
grant execute on function public.handle_cashier_delta(uuid,uuid,numeric) to authenticated;

-- Customer-owned decision endpoint. Substitution is limited to approved products
-- in the same store; cancelling marks the item instead of erasing the audit trail.
create or replace function public.customer_resolve_order_adjustment(
  p_adjustment_id uuid,
  p_decision text,
  p_replacement_product_id uuid default null,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adjustment public.order_adjustments%rowtype;
  v_order public.orders%rowtype;
  v_item public.order_items%rowtype;
  v_replacement public.products%rowtype;
  v_remaining integer;
  v_active_subtotal numeric(10,2);
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_decision not in ('accept_difference','substitute','cancel_item') then
    raise exception 'INVALID_CUSTOMER_DECISION';
  end if;

  select * into v_adjustment
  from public.order_adjustments oa
  where oa.id = p_adjustment_id
    and oa.customer_decision = 'pending'
  for update;

  if not found then raise exception 'ADJUSTMENT_NOT_PENDING'; end if;

  select * into v_order
  from public.orders o
  where o.id = v_adjustment.order_id
    and o.customer_id = (select auth.uid())
  for update;

  if not found then raise exception 'ORDER_NOT_OWNED_BY_CUSTOMER'; end if;

  select * into v_item
  from public.order_items oi
  where oi.id = v_adjustment.order_item_id
    and oi.order_id = v_order.id
  for update;

  if not found then raise exception 'ORDER_ITEM_NOT_FOUND'; end if;

  if p_decision = 'substitute' then
    if p_replacement_product_id is null then
      raise exception 'REPLACEMENT_PRODUCT_REQUIRED';
    end if;
    select * into v_replacement
    from public.products p
    where p.id = p_replacement_product_id
      and p.store_id = v_order.store_id
      and p.status = 'approved'
      and p.is_available = true
    for share;
    if not found then raise exception 'REPLACEMENT_PRODUCT_NOT_AVAILABLE'; end if;

    update public.order_items
    set product_id = v_replacement.id,
        product_name_snapshot = v_replacement.name,
        unit_price_mad = v_replacement.price_mad,
        reference_unit_price_mad = v_replacement.price_mad,
        cashier_unit_price_mad = null,
        line_total_mad = v_replacement.price_mad * quantity,
        cancelled_at = null
    where id = v_item.id;
  elsif p_decision = 'cancel_item' then
    update public.order_items
    set cancelled_at = now()
    where id = v_item.id;
  end if;

  update public.order_adjustments
  set customer_decision = p_decision,
      customer_decision_note = nullif(trim(coalesce(p_note,'')),''),
      decided_at = now(),
      decided_by = (select auth.uid()),
      updated_at = now()
  where id = p_adjustment_id;

  select count(*) into v_remaining
  from public.order_adjustments oa
  where oa.order_id = v_order.id
    and oa.customer_decision = 'pending';

  select coalesce(sum(oi.unit_price_mad * oi.quantity),0)
  into v_active_subtotal
  from public.order_items oi
  where oi.order_id = v_order.id
    and oi.cancelled_at is null;

  update public.orders
  set subtotal_mad = v_active_subtotal,
      total_mad = greatest(0,v_active_subtotal + delivery_fee_mad + customer_surcharge_mad - customer_credit_mad),
      customer_decision_required = (v_remaining > 0),
      status = case when v_remaining = 0 then 'shopping' else 'awaiting_customer_decision' end
  where id = v_order.id;

  return case when v_remaining = 0 then 'shopping' else 'awaiting_customer_decision' end;
end;
$$;

revoke all on function public.customer_resolve_order_adjustment(uuid,text,uuid,text)
  from public, anon;
grant execute on function public.customer_resolve_order_adjustment(uuid,text,uuid,text)
  to authenticated;

-- First-party in-app notifications; rows are created only by the trusted order trigger.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  notification_type text not null check (notification_type in (
    'order_created','order_shopping','customer_decision_required',
    'order_paid_at_cashier','order_en_route','order_delivered',
    'order_cancelled','order_refunded','order_updated'
  )),
  title text not null check (length(trim(title)) between 2 and 120),
  body text not null check (length(trim(body)) between 2 and 500),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx
  on public.notifications(user_id,created_at desc);
create index if not exists notifications_unread_idx
  on public.notifications(user_id,created_at desc) where read_at is null;

alter table public.notifications enable row level security;

drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own on public.notifications
for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists notifications_mark_read_own on public.notifications;
create policy notifications_mark_read_own on public.notifications
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update(read_at) on public.notifications to authenticated;

create or replace function private.notify_order_customer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_title text;
  v_body text;
begin
  if TG_OP = 'INSERT' then
    v_type := 'order_created';
    v_title := 'تم استلام طلبك';
    v_body := 'بدأنا معالجة طلبك. سنحدّثك عند إسناده للمندوب.';
  elsif new.customer_decision_required is distinct from old.customer_decision_required
        and new.customer_decision_required = true then
    v_type := 'customer_decision_required';
    v_title := 'نحتاج قرارك بشأن السعر';
    v_body := 'تغيّر سعر أحد المنتجات عند الكاشير. افتح طلبك للموافقة أو الاستبدال أو الإلغاء.';
  elsif new.status is distinct from old.status then
    case new.status
      when 'shopping' then
        v_type := 'order_shopping'; v_title := 'المندوب يشتري طلبك';
        v_body := 'تم إسناد الطلب ويجري المندوب الشراء مباشرة من المتجر.';
      when 'paid_at_cashier' then
        v_type := 'order_paid_at_cashier'; v_title := 'تم شراء المنتجات';
        v_body := 'تم تسجيل فاتورة الكاشير. يجري تجهيز الطلب للتوصيل.';
      when 'en_route' then
        v_type := 'order_en_route'; v_title := 'طلبك في الطريق';
        v_body := 'انطلق المندوب لتسليم طلبك.';
      when 'delivered' then
        v_type := 'order_delivered'; v_title := 'تم تسليم طلبك';
        v_body := 'تم تسجيل التسليم والتحصيل النقدي.';
      when 'cancelled' then
        v_type := 'order_cancelled'; v_title := 'تم إلغاء الطلب';
        v_body := 'تم تحديث حالة طلبك إلى ملغي.';
      when 'refunded' then
        v_type := 'order_refunded'; v_title := 'تم تحديث رصيد الطلب';
        v_body := 'تم تحديث حالة التسوية الخاصة بطلبك.';
      else
        v_type := 'order_updated'; v_title := 'تم تحديث طلبك';
        v_body := 'حالة طلبك الآن: ' || new.status || '.';
    end case;
  else
    return new;
  end if;

  insert into public.notifications(user_id,order_id,notification_type,title,body)
  values (new.customer_id,new.id,v_type,v_title,v_body);
  return new;
end;
$$;

revoke all on function private.notify_order_customer() from public, anon, authenticated;

drop trigger if exists orders_notify_customer on public.orders;
create trigger orders_notify_customer
after insert or update of status, customer_decision_required
on public.orders
for each row execute function private.notify_order_customer();

-- Receipt registration is possible only after all active item prices have been recorded
-- and all customer decisions have been resolved.
create or replace function public.register_order_purchase_receipt(
  p_order_id uuid,
  p_storage_path text,
  p_cashier_total_mad numeric,
  p_receipt_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_receipt_id uuid;
  v_lower_large numeric(10,2);
  v_lower_small numeric(10,2);
  v_credit numeric(10,2);
  v_surcharge numeric(10,2);
  v_cashier_total numeric(10,2);
  v_active_subtotal numeric(10,2);
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_cashier_total_mad is null or p_cashier_total_mad < 0 then
    raise exception 'INVALID_CASHIER_TOTAL';
  end if;
  if p_storage_path is null or p_storage_path not like p_order_id::text || '/%' then
    raise exception 'INVALID_RECEIPT_PATH';
  end if;

  select * into v_order
  from public.orders o
  where o.id = p_order_id
    and o.courier_id = (select auth.uid())
    and o.fulfillment_mode_snapshot = 'courier_purchase'
  for update;

  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;
  if v_order.status <> 'shopping' then raise exception 'INVALID_ORDER_STATE_TRANSITION'; end if;

  if exists (
    select 1
    from storage.objects so
    where so.bucket_id = 'jib-order-purchase-receipts'
      and so.name = p_storage_path
      and so.owner_id = (select auth.uid())::text
  ) is not true then
    raise exception 'RECEIPT_FILE_NOT_UPLOADED';
  end if;

  if exists (
    select 1 from public.order_items oi
    where oi.order_id = p_order_id
      and oi.cancelled_at is null
      and oi.cashier_unit_price_mad is null
  ) then
    raise exception 'CASHIER_PRICES_INCOMPLETE';
  end if;

  if exists (
    select 1 from public.order_adjustments oa
    where oa.order_id = p_order_id
      and oa.customer_decision = 'pending'
  ) then
    raise exception 'CUSTOMER_DECISION_PENDING';
  end if;

  select
    coalesce(sum(oi.cashier_unit_price_mad * oi.quantity),0),
    coalesce(sum(oi.unit_price_mad * oi.quantity),0),
    coalesce(sum(case
      when oi.cashier_unit_price_mad < oi.unit_price_mad
       and (oi.unit_price_mad - oi.cashier_unit_price_mad) > 1
      then (oi.unit_price_mad - oi.cashier_unit_price_mad) * oi.quantity
      else 0 end),0),
    coalesce(sum(case
      when oi.cashier_unit_price_mad < oi.unit_price_mad
       and (oi.unit_price_mad - oi.cashier_unit_price_mad) <= 1
      then (oi.unit_price_mad - oi.cashier_unit_price_mad) * oi.quantity
      else 0 end),0),
    coalesce(sum(case
      when oi.cashier_unit_price_mad > oi.unit_price_mad
       and exists (
         select 1 from public.order_adjustments oa
         where oa.order_id = p_order_id
           and oa.order_item_id = oi.id
           and oa.reason = 'cashier_higher_over_limit'
           and oa.customer_decision = 'accept_difference'
       )
      then (oi.cashier_unit_price_mad - oi.unit_price_mad) * oi.quantity
      else 0 end),0)
  into v_cashier_total,v_active_subtotal,v_lower_large,v_lower_small,v_surcharge
  from public.order_items oi
  where oi.order_id = p_order_id
    and oi.cancelled_at is null;

  if abs(v_cashier_total - p_cashier_total_mad) > 0.05 then
    raise exception 'RECEIPT_TOTAL_DOES_NOT_MATCH_ITEMS';
  end if;

  v_credit := v_lower_large + v_lower_small;

  insert into public.order_purchase_receipts(
    order_id,uploaded_by,storage_path,cashier_total_mad,purchased_at,receipt_note
  )
  values (
    p_order_id,(select auth.uid()),p_storage_path,p_cashier_total_mad,now(),
    nullif(trim(coalesce(p_receipt_note,'')),'')
  )
  returning id into v_receipt_id;

  update public.order_adjustments
  set customer_decision = 'refund_or_credit',
      decided_at = coalesce(decided_at,now()),
      updated_at = now()
  where order_id = p_order_id
    and reason = 'cashier_lower_gt_1'
    and customer_decision = 'not_required';

  update public.order_adjustments
  set customer_decision = 'refund_or_credit',
      decided_at = coalesce(decided_at,now()),
      updated_at = now()
  where order_id = p_order_id
    and reason = 'cashier_lower_le_1'
    and customer_decision = 'not_required';

  update public.orders
  set cashier_total_mad = p_cashier_total_mad,
      cashier_paid_at = now(),
      subtotal_mad = v_active_subtotal,
      customer_credit_mad = v_credit,
      customer_surcharge_mad = v_surcharge,
      total_mad = greatest(0,v_active_subtotal + delivery_fee_mad + v_surcharge - v_credit),
      customer_decision_required = false,
      status = 'paid_at_cashier'
  where id = p_order_id;

  return v_receipt_id;
end;
$$;

revoke all on function public.register_order_purchase_receipt(uuid,text,numeric,text)
  from public, anon;
grant execute on function public.register_order_purchase_receipt(uuid,text,numeric,text)
  to authenticated;

-- Extend status transitions while preserving existing merchant_accept orders.
create or replace function public.courier_update_order_status(
  p_order_id uuid,
  p_next_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_next_status not in ('picked_up','delivered','en_route') then
    raise exception 'INVALID_COURIER_STATUS';
  end if;

  select * into v_order
  from public.orders o
  where o.id = p_order_id
    and o.courier_id = (select auth.uid())
  for update;

  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;

  if v_order.fulfillment_mode_snapshot = 'courier_purchase'
     and v_order.status = 'paid_at_cashier'
     and p_next_status = 'en_route'
     and v_order.cashier_paid_at is not null then
    update public.orders
    set status = 'en_route'
    where id = p_order_id;

  elsif v_order.fulfillment_mode_snapshot = 'courier_purchase'
     and v_order.status = 'en_route'
     and p_next_status = 'delivered' then
    update public.orders
    set status = 'delivered',
        delivered_at = now(),
        payment_status = 'collected'
    where id = p_order_id;

    insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
    values
      ((select auth.uid()),p_order_id,'delivery_fee_earned',v_order.courier_fee_mad,'مستحق التوصيل؛ لا يخصم منه مبلغ COD'),
      ((select auth.uid()),p_order_id,'cod_collected',v_order.total_mad,'نقدية COD المحصلة بعد تسوية فروقات الكاشير');

  elsif v_order.fulfillment_mode_snapshot = 'merchant_accept'
     and v_order.status = 'assigned'
     and p_next_status = 'picked_up' then
    update public.orders
    set status = 'picked_up',
        picked_up_at = now()
    where id = p_order_id;

  elsif v_order.fulfillment_mode_snapshot = 'merchant_accept'
     and v_order.status = 'picked_up'
     and p_next_status = 'delivered' then
    update public.orders
    set status = 'delivered',
        delivered_at = now(),
        payment_status = 'collected'
    where id = p_order_id;

    insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
    values
      ((select auth.uid()),p_order_id,'delivery_fee_earned',v_order.courier_fee_mad,'مستحق التوصيل؛ لا يخصم منه مبلغ COD'),
      ((select auth.uid()),p_order_id,'cod_collected',v_order.total_mad,'نقدية COD المحصلة؛ سجل مستقل عن مستحق التوصيل');

  else
    raise exception 'INVALID_ORDER_STATE_TRANSITION';
  end if;
end;
$$;

revoke all on function public.courier_update_order_status(uuid,text) from public, anon;
grant execute on function public.courier_update_order_status(uuid,text) to authenticated;

commit;
