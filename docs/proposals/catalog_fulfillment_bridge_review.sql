-- SUPERSEDED: Owner decision recorded 2026-12-11.
-- Do not execute this former catalog_orders -> orders conversion design.
-- New catalog-originated orders must be created directly in public.orders
-- after manager-approved brand/branch/product/price mapping.
-- public.catalog_orders is retained read-only for historical records.
-- Current unified proposal: docs/proposals/JIB_PILOT_UNIFIED_SCHEMA_2026-12-11.sql
-- This file remains in the repository as historical design context only.
--
-- JIB catalog -> operational order bridge
-- REVIEW-ONLY PROPOSAL. This file is intentionally outside supabase/migrations.
-- Do NOT apply directly. Reconcile migration history and run SQL/security tests first.
--
-- Design:
-- 1) JIB Manager explicitly maps each imported listing to an approved operational
--    store + branch, and each imported product to an approved operational product.
-- 2) A catalog order is converted only after Manager confirms the final item prices.
-- 3) Conversion creates exactly one ordinary COD row in public.orders plus order_items.
-- 4) The existing merchant acceptance trigger then invokes AUTO ASSIGN.
-- 5) The catalog order stores the operational order ID so repeated conversion
--    returns the same order. This is conversion idempotency, not customer duplicate
--    submission prevention (duplicates remain manually cancellable as requested).

begin;

alter table public.orders add column if not exists customer_note text;

create table if not exists private.catalog_store_fulfillment_map (
  import_store_id uuid primary key
    references public.catalog_import_stores(id) on delete restrict,
  store_id uuid not null references public.stores(id) on delete restrict,
  branch_id uuid not null,
  is_active boolean not null default true,
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now(),
  constraint catalog_store_fulfillment_branch_store_fk
    foreign key (branch_id, store_id)
    references public.store_branches(id, store_id) on delete restrict
);

create table if not exists private.catalog_product_fulfillment_map (
  import_product_id uuid primary key
    references public.catalog_import_products(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  is_active boolean not null default true,
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now()
);

alter table private.catalog_store_fulfillment_map enable row level security;
alter table private.catalog_product_fulfillment_map enable row level security;

alter table public.catalog_orders
  add column if not exists operational_order_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'catalog_orders_operational_order_id_fkey'
      and conrelid = 'public.catalog_orders'::regclass
  ) then
    alter table public.catalog_orders
      add constraint catalog_orders_operational_order_id_fkey
      foreign key (operational_order_id) references public.orders(id)
      on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'catalog_orders_operational_order_id_key'
      and conrelid = 'public.catalog_orders'::regclass
  ) then
    alter table public.catalog_orders
      add constraint catalog_orders_operational_order_id_key
      unique (operational_order_id);
  end if;
end $$;

create or replace function public.admin_set_catalog_store_fulfillment_map(
  p_import_store_id uuid,
  p_store_id uuid,
  p_branch_id uuid
) returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not (select private.is_admin()) then raise exception 'ADMIN_REQUIRED'; end if;

  if not exists (
    select 1 from public.catalog_import_stores s
    where s.id = p_import_store_id and s.approval_status = 'approved_for_import'
  ) then raise exception 'CATALOG_STORE_NOT_APPROVED'; end if;

  if not exists (
    select 1
    from public.stores s
    join public.store_branches b on b.store_id = s.id
    where s.id = p_store_id and s.status = 'approved'
      and b.id = p_branch_id and b.status = 'approved'
  ) then raise exception 'OPERATIONAL_BRANCH_NOT_APPROVED'; end if;

  insert into private.catalog_store_fulfillment_map
    (import_store_id, store_id, branch_id, is_active, updated_by, updated_at)
  values (p_import_store_id, p_store_id, p_branch_id, true, (select auth.uid()), now())
  on conflict (import_store_id) do update
    set store_id = excluded.store_id,
        branch_id = excluded.branch_id,
        is_active = true,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;
end;
$function$;

create or replace function public.admin_set_catalog_product_fulfillment_map(
  p_import_product_id uuid,
  p_product_id uuid
) returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_import_store_id uuid;
  v_operational_store_id uuid;
begin
  if not (select private.is_admin()) then raise exception 'ADMIN_REQUIRED'; end if;

  select import_store_id into v_import_store_id
  from public.catalog_import_products
  where id = p_import_product_id and approval_status = 'approved_for_import';

  if v_import_store_id is null then raise exception 'CATALOG_PRODUCT_NOT_APPROVED'; end if;

  select store_id into v_operational_store_id
  from private.catalog_store_fulfillment_map
  where import_store_id = v_import_store_id and is_active = true;

  if v_operational_store_id is null then raise exception 'CATALOG_STORE_FULFILLMENT_NOT_MAPPED'; end if;

  if not exists (
    select 1 from public.products p
    where p.id = p_product_id
      and p.store_id = v_operational_store_id
      and p.status = 'approved' and p.is_available = true
  ) then raise exception 'OPERATIONAL_PRODUCT_NOT_AVAILABLE'; end if;

  insert into private.catalog_product_fulfillment_map
    (import_product_id, product_id, is_active, updated_by, updated_at)
  values (p_import_product_id, p_product_id, true, (select auth.uid()), now())
  on conflict (import_product_id) do update
    set product_id = excluded.product_id,
        is_active = true,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;
end;
$function$;

create or replace function public.admin_convert_catalog_order_to_order(
  p_catalog_order_id uuid
) returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_catalog public.catalog_orders%rowtype;
  v_import_store_id uuid;
  v_store_id uuid;
  v_branch_id uuid;
  v_branch public.store_branches%rowtype;
  v_order_id uuid;
  v_distance numeric(8,2);
  v_delivery_fee numeric(10,2);
  v_courier_fee numeric(10,2);
  v_subtotal numeric(10,2);
begin
  if not (select private.is_admin()) then raise exception 'ADMIN_REQUIRED'; end if;

  select * into v_catalog
  from public.catalog_orders
  where id = p_catalog_order_id
  for update;

  if not found then raise exception 'CATALOG_ORDER_NOT_AVAILABLE'; end if;
  if v_catalog.operational_order_id is not null then
    return v_catalog.operational_order_id;
  end if;
  if v_catalog.status <> 'confirmed' then
    raise exception 'CATALOG_ORDER_MUST_BE_CONFIRMED';
  end if;
  if v_catalog.customer_latitude is null or v_catalog.customer_longitude is null then
    raise exception 'VALID_DELIVERY_LOCATION_REQUIRED';
  end if;

  select ip.import_store_id into v_import_store_id
  from public.catalog_order_items oi
  join public.catalog_import_products ip on ip.id = oi.import_product_id
  where oi.order_id = p_catalog_order_id
  limit 1;

  if v_import_store_id is null or exists (
    select 1
    from public.catalog_order_items oi
    join public.catalog_import_products ip on ip.id = oi.import_product_id
    where oi.order_id = p_catalog_order_id and ip.import_store_id <> v_import_store_id
  ) then raise exception 'ONE_OPERATIONAL_STORE_PER_ORDER'; end if;

  select m.store_id, m.branch_id into v_store_id, v_branch_id
  from private.catalog_store_fulfillment_map m
  where m.import_store_id = v_import_store_id and m.is_active = true;

  if v_store_id is null or v_branch_id is null then
    raise exception 'CATALOG_STORE_FULFILLMENT_NOT_MAPPED';
  end if;

  select b.* into v_branch
  from public.store_branches b
  join public.stores s on s.id = b.store_id
  where b.id = v_branch_id and b.store_id = v_store_id
    and b.status = 'approved' and s.status = 'approved'
    and public.is_branch_open_now(b.id)
  for share of b, s;

  if not found then raise exception 'BRANCH_NOT_AVAILABLE'; end if;

  if not exists (
    select 1 from public.delivery_settings
    where singleton = true and delivery_fee_enabled = true
  ) then raise exception 'DELIVERY_PRICING_NOT_CONFIGURED'; end if;

  if exists (
    select 1
    from public.catalog_order_items oi
    join public.catalog_import_products ip on ip.id = oi.import_product_id
    left join private.catalog_product_fulfillment_map pm
      on pm.import_product_id = ip.id and pm.is_active = true
    left join public.products p on p.id = pm.product_id
    where oi.order_id = p_catalog_order_id
      and (pm.product_id is null or p.id is null
        or p.store_id <> v_store_id
        or p.status <> 'approved' or p.is_available <> true
        or p.price_mad <> oi.unit_price_mad)
  ) then raise exception 'CATALOG_PRODUCT_MAPPING_OR_PRICE_INVALID'; end if;

  select round((6371 * 2 * asin(least(1, sqrt(
    power(sin(radians((v_catalog.customer_latitude - v_branch.latitude) / 2)),2) +
    cos(radians(v_branch.latitude)) * cos(radians(v_catalog.customer_latitude)) *
    power(sin(radians((v_catalog.customer_longitude - v_branch.longitude) / 2)),2)
  ))))::numeric, 2)
  into v_distance;

  v_delivery_fee := private.customer_delivery_fee_for_distance(v_distance);
  v_courier_fee := private.courier_fee_for_distance(v_distance);

  select coalesce(sum(oi.line_total_mad),0)
  into v_subtotal
  from public.catalog_order_items oi
  where oi.order_id = p_catalog_order_id;

  if v_subtotal <= 0 or v_subtotal <> v_catalog.subtotal_mad then
    raise exception 'CATALOG_ORDER_TOTAL_MISMATCH';
  end if;

  insert into public.orders (
    customer_id, customer_phone, store_id, branch_id, status,
    payment_method, payment_status, delivery_address,
    customer_latitude, customer_longitude, estimated_distance_km, customer_note,
    subtotal_mad, delivery_fee_mad, total_mad, courier_fee_mad
  ) values (
    v_catalog.customer_id, v_catalog.customer_phone, v_store_id, v_branch_id, 'placed',
    'cash_on_delivery', 'pending', v_catalog.delivery_address,
    v_catalog.customer_latitude, v_catalog.customer_longitude, v_distance, v_catalog.customer_note,
    v_subtotal, v_delivery_fee, v_subtotal + v_delivery_fee, v_courier_fee
  ) returning id into v_order_id;

  insert into public.order_items (
    order_id, product_id, product_name_snapshot, unit_price_mad,
    quantity, line_total_mad, customization_snapshot, customization_total_mad
  )
  select v_order_id, pm.product_id, oi.product_name_snapshot, oi.unit_price_mad,
    oi.quantity, oi.line_total_mad, '[]'::jsonb, 0
  from public.catalog_order_items oi
  join private.catalog_product_fulfillment_map pm
    on pm.import_product_id = oi.import_product_id and pm.is_active = true
  where oi.order_id = p_catalog_order_id;

  update public.catalog_orders
  set operational_order_id = v_order_id,
      manager_note = concat_ws(E'\n', nullif(manager_note,''), 'تم إنشاء الطلب التشغيلي: ' || v_order_id::text),
      updated_at = now(),
      managed_by = (select auth.uid())
  where id = p_catalog_order_id;

  return v_order_id;
end;
$function$;

revoke all on function public.admin_set_catalog_store_fulfillment_map(uuid,uuid,uuid) from public, anon;
revoke all on function public.admin_set_catalog_product_fulfillment_map(uuid,uuid) from public, anon;
revoke all on function public.admin_convert_catalog_order_to_order(uuid) from public, anon;
grant execute on function public.admin_set_catalog_store_fulfillment_map(uuid,uuid,uuid) to authenticated;
grant execute on function public.admin_set_catalog_product_fulfillment_map(uuid,uuid) to authenticated;
grant execute on function public.admin_convert_catalog_order_to_order(uuid) to authenticated;

commit;
