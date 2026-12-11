
-- Owner-operated JIB catalog ordering. No courier account is required for initial manual fulfillment.
create table if not exists public.catalog_orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete restrict,
  customer_phone text not null,
  delivery_address text not null,
  delivery_city text not null default 'Rabat',
  customer_note text,
  status text not null default 'placed'
    check (status in ('placed','confirmed','preparing','ready_for_pickup','out_for_delivery','delivered','cancelled')),
  subtotal_mad numeric(10,2) not null default 0 check (subtotal_mad >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  managed_by uuid references auth.users(id)
);
create table if not exists public.catalog_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.catalog_orders(id) on delete cascade,
  import_product_id uuid not null references public.catalog_import_products(id) on delete restrict,
  store_name_snapshot text not null,
  product_name_snapshot text not null,
  unit_price_mad numeric(10,2) not null check (unit_price_mad > 0),
  quantity integer not null check (quantity between 1 and 50),
  line_total_mad numeric(10,2) not null check (line_total_mad > 0),
  created_at timestamptz not null default now()
);
create index if not exists catalog_orders_customer_created_idx on public.catalog_orders(customer_id,created_at desc);
create index if not exists catalog_orders_status_created_idx on public.catalog_orders(status,created_at desc);
create index if not exists catalog_order_items_order_idx on public.catalog_order_items(order_id);
alter table public.catalog_orders enable row level security;
alter table public.catalog_order_items enable row level security;
drop policy if exists catalog_orders_customer_or_admin_read on public.catalog_orders;
create policy catalog_orders_customer_or_admin_read on public.catalog_orders
for select to authenticated
using (customer_id=(select auth.uid()) or (select private.is_admin()));
drop policy if exists catalog_order_items_customer_or_admin_read on public.catalog_order_items;
create policy catalog_order_items_customer_or_admin_read on public.catalog_order_items
for select to authenticated
using (exists(select 1 from public.catalog_orders o where o.id=order_id and (o.customer_id=(select auth.uid()) or (select private.is_admin()))));
revoke all on public.catalog_orders from anon, authenticated;
revoke all on public.catalog_order_items from anon, authenticated;
grant select on public.catalog_orders, public.catalog_order_items to authenticated;

create or replace function public.create_catalog_order(
  p_customer_phone text,
  p_delivery_address text,
  p_delivery_city text,
  p_customer_note text,
  p_items jsonb
) returns uuid
language plpgsql security definer set search_path=''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_order_id uuid;
  v_item jsonb;
  v_product public.catalog_import_products%rowtype;
  v_store public.catalog_import_stores%rowtype;
  v_qty integer;
  v_subtotal numeric(10,2):=0;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_customer_phone,'')))<8 or translate(p_customer_phone,'+0123456789 ()-','')<>'' then
    raise exception 'CUSTOMER_PHONE_REQUIRED';
  end if;
  if length(trim(coalesce(p_delivery_address,'')))<8 then raise exception 'DELIVERY_ADDRESS_REQUIRED'; end if;
  if length(trim(coalesce(p_delivery_city,'')))<2 then raise exception 'DELIVERY_CITY_REQUIRED'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then
    raise exception 'INVALID_ORDER_ITEMS';
  end if;
  insert into public.catalog_orders(customer_id,customer_phone,delivery_address,delivery_city,customer_note)
  values(v_user,trim(p_customer_phone),trim(p_delivery_address),trim(p_delivery_city),nullif(trim(coalesce(p_customer_note,'')),'')) returning id into v_order_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty<1 or v_qty>50 then raise exception 'INVALID_ITEM_QUANTITY'; end if;
    select * into v_product from public.catalog_import_products p
    where p.id=(v_item->>'product_id')::uuid
      and p.approval_status='approved_for_import'
      and p.jib_price_mad is not null
      and p.price_source_status='merchant_confirmed'
    for share;
    if not found then raise exception 'CATALOG_PRODUCT_NOT_ORDERABLE'; end if;
    select * into v_store from public.catalog_import_stores s
    where s.id=v_product.import_store_id
      and s.approval_status='approved_for_import'
      and s.partnership_status='authorized'
      and s.external_key not like 'branch:%'
    for share;
    if not found then raise exception 'CATALOG_STORE_NOT_AVAILABLE'; end if;
    if exists(select 1 from public.catalog_order_items oi join public.catalog_import_products p on p.id=oi.import_product_id
      where oi.order_id=v_order_id and p.import_store_id<>v_product.import_store_id) then
      raise exception 'ONE_BRAND_PER_ORDER';
    end if;
    insert into public.catalog_order_items(order_id,import_product_id,store_name_snapshot,product_name_snapshot,unit_price_mad,quantity,line_total_mad)
    values(v_order_id,v_product.id,v_store.store_name,v_product.product_name,v_product.jib_price_mad,v_qty,v_product.jib_price_mad*v_qty);
    v_subtotal:=v_subtotal+(v_product.jib_price_mad*v_qty);
  end loop;
  update public.catalog_orders set subtotal_mad=v_subtotal where id=v_order_id;
  return v_order_id;
end;
$function$;
revoke all on function public.create_catalog_order(text,text,text,text,jsonb) from public, anon;
grant execute on function public.create_catalog_order(text,text,text,text,jsonb) to authenticated;

create or replace function public.admin_update_catalog_order_status(p_order_id uuid,p_status text,p_note text default null)
returns void language plpgsql security definer set search_path=''
as $function$
begin
  if not (select private.is_admin()) then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('confirmed','preparing','ready_for_pickup','out_for_delivery','delivered','cancelled') then
    raise exception 'INVALID_CATALOG_ORDER_STATUS';
  end if;
  update public.catalog_orders set status=p_status,customer_note=case when nullif(trim(coalesce(p_note,'')),'') is null then customer_note else left(trim(p_note),500) end,
    managed_by=(select auth.uid()),updated_at=now()
  where id=p_order_id and status not in ('delivered','cancelled');
  if not found then raise exception 'CATALOG_ORDER_NOT_AVAILABLE'; end if;
end;
$function$;
revoke all on function public.admin_update_catalog_order_status(uuid,text,text) from public, anon;
grant execute on function public.admin_update_catalog_order_status(uuid,text,text) to authenticated;

-- The owner has confirmed all currently listed brand/branch candidates for the initial operating model.
update public.catalog_import_stores
set approval_status='approved_for_import', partnership_status='authorized',
    evidence=concat_ws(E'\n',nullif(evidence,''),'JIB owner confirmed initial operating authorization on 2026-12-06; branch candidates remain internal-only.')
where external_key like 'branch:%';
update public.catalog_import_stores
set approval_status='approved_for_import', partnership_status='authorized'
where external_key not like 'branch:%';
update public.catalog_import_products
set price_source_status='merchant_confirmed'
where jib_price_mad is not null and approval_status='approved_for_import';

create or replace view public.customer_catalog_stores
with (security_invoker=true,security_barrier=true)
as select s.id,s.store_name,s.category
from public.catalog_import_stores s
where s.approval_status='approved_for_import'
  and s.partnership_status='authorized'
  and s.external_key not like 'branch:%';

create or replace view public.customer_catalog_products
with (security_invoker=true,security_barrier=true)
as select p.id,p.import_store_id,p.product_name,p.category,p.observed_price_mad,p.jib_price_mad,p.price_source_status
from public.catalog_import_products p
join public.catalog_import_stores s on s.id=p.import_store_id
where p.approval_status='approved_for_import'
  and s.approval_status='approved_for_import'
  and s.partnership_status='authorized'
  and s.external_key not like 'branch:%';

grant select on public.customer_catalog_stores, public.customer_catalog_products to anon, authenticated;
