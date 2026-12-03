
-- JIB V2: isolated schema for a clean application database.
-- This migration is intended for a NEW, EMPTY Supabase project.
create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  name text not null check (length(trim(name)) between 2 and 100),
  category text not null check (category in ('restaurant','cafe','grocery','bakery','pharmacy','retail','other')),
  description text,
  phone text,
  city text not null default 'Rabat',
  logo_url text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.store_members (
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null default 'owner' check (member_role in ('owner','manager')),
  created_at timestamptz not null default now(),
  primary key (store_id,user_id)
);

create table public.store_branches (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 100),
  address text not null check (length(trim(address)) >= 5),
  city text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  is_open boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_branches_id_store_id_uq unique (id,store_id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 120),
  description text,
  category text,
  price_mad numeric(10,2) not null check (price_mad > 0),
  image_url text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.courier_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  legal_name text not null check (length(trim(legal_name)) between 3 and 120),
  identity_document_path text not null,
  kyc_status text not null default 'pending' check (kyc_status in ('pending','approved','rejected')),
  kyc_review_note text,
  kyc_reviewed_at timestamptz,
  city text not null default 'Rabat',
  vehicle_type text not null check (vehicle_type in ('bicycle','motorcycle','car','walk','other')),
  is_approved boolean not null default false,
  is_online boolean not null default false,
  current_latitude double precision check (current_latitude between -90 and 90),
  current_longitude double precision check (current_longitude between -180 and 180),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.delivery_settings (
  singleton boolean primary key default true check (singleton),
  delivery_fee_enabled boolean not null default false,
  customer_delivery_fee_mad numeric(10,2) not null default 0 check (customer_delivery_fee_mad >= 0),
  updated_at timestamptz not null default now()
);
insert into public.delivery_settings(singleton) values (true) on conflict do nothing;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id),
  customer_phone text not null check (length(trim(customer_phone))>=8 and translate(customer_phone,'+0123456789 ()-','')=''),
  store_id uuid not null references public.stores(id),
  branch_id uuid not null references public.store_branches(id),
  courier_id uuid references auth.users(id),
  status text not null default 'placed' check (status in ('placed','accepted','assigned','picked_up','delivered','cancelled')),
  payment_method text not null default 'cash_on_delivery' check (payment_method = 'cash_on_delivery'),
  payment_status text not null default 'pending' check (payment_status in ('pending','collected','reconciled')),
  delivery_address text not null,
  customer_latitude double precision not null check (customer_latitude between -90 and 90),
  customer_longitude double precision not null check (customer_longitude between -180 and 180),
  estimated_distance_km numeric(8,2) not null check (estimated_distance_km >= 0),
  subtotal_mad numeric(10,2) not null check (subtotal_mad >= 0),
  delivery_fee_mad numeric(10,2) not null check (delivery_fee_mad >= 0),
  total_mad numeric(10,2) not null check (total_mad >= 0),
  courier_fee_mad numeric(10,2) not null check (courier_fee_mad >= 0),
  merchant_accepted_at timestamptz,
  courier_assigned_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_branch_store_match foreign key (branch_id,store_id)
    references public.store_branches(id,store_id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name_snapshot text not null,
  unit_price_mad numeric(10,2) not null check (unit_price_mad > 0),
  quantity integer not null check (quantity between 1 and 50),
  line_total_mad numeric(10,2) not null check (line_total_mad > 0),
  created_at timestamptz not null default now()
);

create table public.courier_location_events (
  id bigint generated always as identity primary key,
  courier_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision,
  recorded_at timestamptz not null default now()
);

create table public.courier_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  courier_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id),
  entry_type text not null check (entry_type in ('delivery_fee_earned','cod_collected','cod_remitted','settlement','adjustment')),
  amount_mad numeric(10,2) not null,
  note text,
  created_at timestamptz not null default now()
);

create table public.courier_settlements (
  id uuid primary key default gen_random_uuid(),
  courier_id uuid not null references auth.users(id),
  period_start date not null,
  period_end date not null,
  delivery_earnings_mad numeric(10,2) not null check (delivery_earnings_mad >= 0),
  status text not null default 'pending' check (status in ('pending','paid')),
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  paid_by uuid references auth.users(id),
  paid_at timestamptz,
  constraint courier_settlement_period_valid check (period_end >= period_start and period_end - period_start <= 14),
  constraint courier_settlement_unique_period unique (courier_id,period_start,period_end)
);

create index stores_status_category_idx on public.stores(status,category);
create index store_branches_store_status_idx on public.store_branches(store_id,status);
create index products_store_status_idx on public.products(store_id,status,is_available);
create index store_members_user_idx on public.store_members(user_id);
create index orders_customer_created_idx on public.orders(customer_id,created_at desc);
create index orders_store_status_idx on public.orders(store_id,status,created_at);
create index orders_courier_status_idx on public.orders(courier_id,status);
create index courier_profiles_dispatch_idx on public.courier_profiles(city,is_approved,is_online,last_seen_at);
create index courier_location_events_courier_time_idx on public.courier_location_events(courier_id,recorded_at desc);
create index courier_ledger_courier_time_idx on public.courier_wallet_ledger(courier_id,created_at desc);

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function private.set_updated_at();
create trigger stores_set_updated_at before update on public.stores
for each row execute function private.set_updated_at();
create trigger branches_set_updated_at before update on public.store_branches
for each row execute function private.set_updated_at();
create trigger products_set_updated_at before update on public.products
for each row execute function private.set_updated_at();
create trigger couriers_set_updated_at before update on public.courier_profiles
for each row execute function private.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles(id,full_name,phone)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'phone','')),'')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created_jib_v2
after insert on auth.users for each row execute function private.handle_new_user();

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_store_member(p_store_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.store_members m
    where m.store_id = p_store_id and m.user_id = (select auth.uid())
  );
$$;

grant usage on schema private to anon, authenticated;
revoke all on function private.is_admin() from public;
revoke all on function private.is_store_member(uuid) from public;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.is_store_member(uuid) to anon, authenticated;

create or replace function private.add_store_owner()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.store_members(store_id,user_id,member_role)
  values (new.id,new.owner_id,'owner')
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.add_store_owner() from public, anon, authenticated;
create trigger stores_add_owner after insert on public.stores
for each row execute function private.add_store_owner();

alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.stores enable row level security;
alter table public.store_members enable row level security;
alter table public.store_branches enable row level security;
alter table public.products enable row level security;
alter table public.courier_profiles enable row level security;
alter table public.delivery_settings enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.courier_location_events enable row level security;
alter table public.courier_wallet_ledger enable row level security;
alter table public.courier_settlements enable row level security;

create policy profiles_read_self_or_admin on public.profiles
for select to authenticated using (id = (select auth.uid()) or (select private.is_admin()));
create policy profiles_update_self on public.profiles
for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy admin_users_read_self_or_admin on public.admin_users
for select to authenticated using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy stores_read_public_or_owner on public.stores
for select to anon, authenticated
using (status = 'approved'
  or owner_id = (select auth.uid())
  or (select private.is_store_member(id))
  or (select private.is_admin()));
create policy stores_insert_owner_pending on public.stores
for insert to authenticated
with check (owner_id = (select auth.uid()) and status = 'pending');
create policy stores_admin_update on public.stores
for update to authenticated using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy store_members_read_self_or_admin on public.store_members
for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy branches_read_approved_or_member on public.store_branches
for select to anon, authenticated
using (
  (status = 'approved' and exists (
    select 1 from public.stores s where s.id = store_id and s.status = 'approved'
  ))
  or (select private.is_store_member(store_id))
  or (select private.is_admin())
);
create policy branches_insert_member on public.store_branches
for insert to authenticated
with check ((select private.is_store_member(store_id)) and status = 'pending');
create policy branches_update_member_or_admin on public.store_branches
for update to authenticated
using ((select private.is_store_member(store_id)) or (select private.is_admin()))
with check ((select private.is_store_member(store_id)) or (select private.is_admin()));

create policy products_read_approved_or_member on public.products
for select to anon, authenticated
using (
  (status = 'approved' and is_available and exists (
    select 1 from public.stores s where s.id = store_id and s.status = 'approved'
  ))
  or (select private.is_store_member(store_id))
  or (select private.is_admin())
);
create policy products_insert_member_pending on public.products
for insert to authenticated
with check ((select private.is_store_member(store_id)) and status = 'pending');
create policy products_update_member_or_admin on public.products
for update to authenticated
using ((select private.is_store_member(store_id)) or (select private.is_admin()))
with check ((select private.is_store_member(store_id)) or (select private.is_admin()));

-- Create the private bucket in Supabase Dashboard > Storage before applying this migration.
-- Bucket ID: jib-courier-kyc; public: off; max size: 5MB; MIME: JPEG, PNG, PDF.

create policy couriers_read_self_or_admin on public.courier_profiles
for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy courier_kyc_storage_owner_upload on storage.objects
for insert to authenticated
with check (
  bucket_id='jib-courier-kyc'
  and (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy courier_kyc_storage_owner_or_admin_read on storage.objects
for select to authenticated
using (
  bucket_id='jib-courier-kyc'
  and ((storage.foldername(name))[1]=(select auth.uid())::text or (select private.is_admin()))
);
create policy courier_kyc_storage_owner_delete on storage.objects
for delete to authenticated
using (
  bucket_id='jib-courier-kyc'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and (
    not exists (select 1 from public.courier_profiles cp where cp.user_id=(select auth.uid()))
    or exists (select 1 from public.courier_profiles cp where cp.user_id=(select auth.uid()) and cp.is_approved=false)
  )
);

create policy delivery_settings_public_read on public.delivery_settings
for select to anon, authenticated using (true);
create policy delivery_settings_admin_update on public.delivery_settings
for update to authenticated using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy orders_read_participants on public.orders
for select to authenticated
using (
  customer_id = (select auth.uid())
  or courier_id = (select auth.uid())
  or (select private.is_store_member(store_id))
  or (select private.is_admin())
);

create policy order_items_read_participant on public.order_items
for select to authenticated
using (exists (
  select 1 from public.orders o where o.id = order_id
));

create policy courier_location_read_self_or_admin on public.courier_location_events
for select to authenticated
using (courier_id = (select auth.uid()) or (select private.is_admin()));
create policy courier_location_insert_online_self on public.courier_location_events
for insert to authenticated
with check (
  courier_id = (select auth.uid())
  and exists (
    select 1 from public.courier_profiles cp
    where cp.user_id = (select auth.uid())
      and cp.is_approved = true and cp.is_online = true
  )
);

create policy courier_ledger_read_self_or_admin on public.courier_wallet_ledger
for select to authenticated
using (courier_id = (select auth.uid()) or (select private.is_admin()));

create policy courier_settlements_read_self_or_admin on public.courier_settlements
for select to authenticated
using (courier_id = (select auth.uid()) or (select private.is_admin()));

-- Store-owner onboarding is an authenticated RPC; a user cannot choose an approved status.
create or replace function public.request_store(
  p_name text,
  p_category text,
  p_description text,
  p_phone text,
  p_city text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_name,''))) < 2 then raise exception 'STORE_NAME_REQUIRED'; end if;
  if p_category not in ('restaurant','cafe','grocery','bakery','pharmacy','retail','other') then
    raise exception 'INVALID_STORE_CATEGORY';
  end if;
  insert into public.stores(owner_id,name,category,description,phone,city,status)
  values ((select auth.uid()),trim(p_name),p_category,nullif(trim(p_description),''),nullif(trim(p_phone),''),coalesce(nullif(trim(p_city),''),'Rabat'),'pending')
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.request_store(text,text,text,text,text) from public, anon;
grant execute on function public.request_store(text,text,text,text,text) to authenticated;

-- Create each order from trusted catalogue prices in one database transaction.
create or replace function public.create_order(
  p_branch_id uuid,
  p_delivery_address text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_items jsonb
)
returns uuid language plpgsql security definer set search_path = ''
as $$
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
  if v_customer_phone is null or length(v_customer_phone)<8 or v_customer_phone !~ '^[+0-9][0-9 +()-]{7,19}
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

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);
  v_courier_fee := case when v_distance <= 5 then 10 when v_distance <= 13 then 20 else 25 end;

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
    insert into public.order_items(order_id,product_id,product_name_snapshot,unit_price_mad,quantity,line_total_mad)
    values (v_order_id,v_product.id,v_product.name,v_product.price_mad,v_qty,v_product.price_mad*v_qty);
    v_subtotal := v_subtotal + (v_product.price_mad*v_qty);
  end loop;

  v_total := v_subtotal + v_delivery_fee;
  update public.orders set subtotal_mad=v_subtotal,total_mad=v_total where id=v_order_id;
  return v_order_id;
end;
$$;
revoke all on function public.create_order(uuid,text,double precision,double precision,jsonb) from public, anon;
grant execute on function public.create_order(uuid,text,double precision,double precision,jsonb) to authenticated;

-- Internal dispatcher: auto-assigns an online, approved courier, never asks for accept/reject.
create or replace function private.auto_dispatch_city(p_city text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_order record;
  v_courier uuid;
  v_count integer := 0;
begin
  for v_order in
    select o.id, o.branch_id, b.latitude, b.longitude
    from public.orders o
    join public.store_branches b on b.id = o.branch_id
    where o.status = 'accepted' and o.courier_id is null and b.city = p_city
    order by o.created_at
    for update of o skip locked
  loop
    v_courier := null;
    select cp.user_id into v_courier
    from public.courier_profiles cp
    where cp.city = p_city and cp.is_approved = true and cp.is_online = true
      and cp.last_seen_at > now() - interval '60 seconds'
      and cp.current_latitude is not null and cp.current_longitude is not null
      and not exists (
        select 1 from public.orders active
        where active.courier_id = cp.user_id
          and active.status in ('assigned','picked_up')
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
      set courier_id=v_courier,status='assigned',courier_assigned_at=now()
      where id=v_order.id and courier_id is null and status='accepted';
      if found then v_count := v_count + 1; end if;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.auto_dispatch_city(text) from public, anon, authenticated;

create or replace function public.merchant_accept_order(p_order_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_city text;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  select b.city into v_city
  from public.orders o
  join public.store_branches b on b.id=o.branch_id
  where o.id=p_order_id and private.is_store_member(o.store_id)
    and o.status='placed'
  for update of o;
  if not found then raise exception 'ORDER_NOT_AVAILABLE_TO_MERCHANT'; end if;
  update public.orders set status='accepted',merchant_accepted_at=now()
  where id=p_order_id and status='placed';
  perform private.auto_dispatch_city(v_city);
  return (select status from public.orders where id=p_order_id);
end;
$$;
revoke all on function public.merchant_accept_order(uuid) from public, anon;
grant execute on function public.merchant_accept_order(uuid) to authenticated;

create or replace function public.courier_set_online(
  p_online boolean,
  p_latitude double precision,
  p_longitude double precision
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_city text;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_online and (p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180) then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  update public.courier_profiles
  set is_online=p_online,
      current_latitude=case when p_online then p_latitude else null end,
      current_longitude=case when p_online then p_longitude else null end,
      last_seen_at=case when p_online then now() else null end
  where user_id=(select auth.uid()) and is_approved=true
  returning city into v_city;
  if not found then raise exception 'COURIER_NOT_APPROVED'; end if;
  if p_online then
    insert into public.courier_location_events(courier_id,latitude,longitude)
    values ((select auth.uid()),p_latitude,p_longitude);
    perform private.auto_dispatch_city(v_city);
  end if;
end;
$$;
revoke all on function public.courier_set_online(boolean,double precision,double precision) from public, anon;
grant execute on function public.courier_set_online(boolean,double precision,double precision) to authenticated;

create or replace function public.courier_heartbeat(
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision default null
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  update public.courier_profiles
  set current_latitude=p_latitude,current_longitude=p_longitude,last_seen_at=now()
  where user_id=(select auth.uid()) and is_approved=true and is_online=true;
  if not found then raise exception 'COURIER_NOT_ONLINE'; end if;
  insert into public.courier_location_events(courier_id,latitude,longitude,accuracy_m)
  values ((select auth.uid()),p_latitude,p_longitude,p_accuracy_m);
end;
$$;
revoke all on function public.courier_heartbeat(double precision,double precision,double precision) from public, anon;
grant execute on function public.courier_heartbeat(double precision,double precision,double precision) to authenticated;

create or replace function public.courier_update_order_status(
  p_order_id uuid,
  p_next_status text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_order public.orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_next_status not in ('picked_up','delivered') then raise exception 'INVALID_COURIER_STATUS'; end if;
  select * into v_order from public.orders
  where id=p_order_id and courier_id=(select auth.uid())
  for update;
  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;

  if v_order.status='assigned' and p_next_status='picked_up' then
    update public.orders set status='picked_up',picked_up_at=now() where id=p_order_id;
  elsif v_order.status='picked_up' and p_next_status='delivered' then
    update public.orders set status='delivered',delivered_at=now(),payment_status='collected' where id=p_order_id;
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

create or replace function public.customer_cancel_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  update public.orders set status='cancelled',cancelled_at=now()
  where id=p_order_id and customer_id=(select auth.uid()) and status='placed';
  if not found then raise exception 'ORDER_NOT_CANCELLABLE'; end if;
end;
$$;
revoke all on function public.customer_cancel_order(uuid) from public, anon;
grant execute on function public.customer_cancel_order(uuid) to authenticated;

create or replace function public.admin_review_store(p_store_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.stores set status=p_status where id=p_store_id;
  if not found then raise exception 'STORE_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_store(uuid,text) from public, anon;
grant execute on function public.admin_review_store(uuid,text) to authenticated;

create or replace function public.admin_review_branch(p_branch_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.store_branches set status=p_status where id=p_branch_id;
  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_branch(uuid,text) from public, anon;
grant execute on function public.admin_review_branch(uuid,text) to authenticated;

create or replace function public.admin_review_product(p_product_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.products set status=p_status where id=p_product_id;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_product(uuid,text) from public, anon;
grant execute on function public.admin_review_product(uuid,text) to authenticated;

create or replace function public.admin_review_courier(
  p_courier_id uuid,
  p_approved boolean,
  p_review_note text default null
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_approved and not exists (
    select 1
    from public.courier_profiles cp
    join storage.objects so
      on so.bucket_id='jib-courier-kyc'
      and so.name=cp.identity_document_path
      and so.owner_id=p_courier_id::text
    where cp.user_id=p_courier_id
      and length(trim(cp.legal_name))>=3
      and cp.identity_document_path like p_courier_id::text || '/%'
  ) then raise exception 'COURIER_KYC_DOCUMENT_REQUIRED'; end if;
  update public.courier_profiles
  set is_approved=p_approved,is_online=false,last_seen_at=null,
      kyc_status=case when p_approved then 'approved' else 'rejected' end,
      kyc_review_note=nullif(trim(p_review_note),''),
      kyc_reviewed_at=now()
  where user_id=p_courier_id;
  if not found then raise exception 'COURIER_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_courier(uuid,boolean,text) from public, anon;
grant execute on function public.admin_review_courier(uuid,boolean,text) to authenticated;

create or replace function public.courier_resubmit_kyc(
  p_legal_name text,
  p_document_path text,
  p_city text,
  p_vehicle_type text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_legal_name,''))) < 3 then raise exception 'LEGAL_NAME_REQUIRED'; end if;
  if p_document_path is null or p_document_path not like v_user::text || '/%' then
    raise exception 'OWN_KYC_DOCUMENT_PATH_REQUIRED';
  end if;
  if not exists (
    select 1 from storage.objects so
    where so.bucket_id='jib-courier-kyc'
      and so.name=p_document_path
      and so.owner_id=v_user::text
  ) then raise exception 'KYC_DOCUMENT_NOT_UPLOADED'; end if;
  if p_vehicle_type not in ('bicycle','motorcycle','car','walk','other') then
    raise exception 'INVALID_VEHICLE_TYPE';
  end if;
  if exists (select 1 from public.courier_profiles cp where cp.user_id=v_user and cp.is_approved=true) then
    raise exception 'COURIER_ALREADY_APPROVED';
  end if;
  insert into public.courier_profiles(
    user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,kyc_reviewed_at,
    city,vehicle_type,is_approved,is_online
  ) values (
    v_user,trim(p_legal_name),p_document_path,'pending',null,null,
    coalesce(nullif(trim(p_city),''),'Rabat'),p_vehicle_type,false,false
  )
  on conflict (user_id) do update set
    legal_name=excluded.legal_name,
    identity_document_path=excluded.identity_document_path,
    kyc_status='pending',kyc_review_note=null,kyc_reviewed_at=null,
    city=excluded.city,vehicle_type=excluded.vehicle_type,is_online=false,last_seen_at=null;
end;
$$;
revoke all on function public.courier_resubmit_kyc(text,text,text,text) from public, anon;
grant execute on function public.courier_resubmit_kyc(text,text,text,text) to authenticated;

create or replace function public.courier_wallet_summary()
returns table (
  total_delivery_earned_mad numeric,
  total_settled_mad numeric,
  delivery_balance_mad numeric,
  cod_held_mad numeric
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  return query
  select
    coalesce(sum(l.amount_mad) filter (where l.entry_type='delivery_fee_earned'),0),
    coalesce(-sum(l.amount_mad) filter (where l.entry_type='settlement'),0),
    coalesce(sum(l.amount_mad) filter (where l.entry_type in ('delivery_fee_earned','settlement')),0),
    coalesce(sum(l.amount_mad) filter (where l.entry_type in ('cod_collected','cod_remitted')),0)
  from public.courier_wallet_ledger l
  where l.courier_id=(select auth.uid());
end;
$$;
revoke all on function public.courier_wallet_summary() from public, anon;
grant execute on function public.courier_wallet_summary() to authenticated;

create or replace function public.admin_reconcile_cod(p_order_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_order public.orders%rowtype;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select * into v_order from public.orders
  where id=p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status<>'delivered' or v_order.payment_status<>'collected' or v_order.courier_id is null then
    raise exception 'COD_NOT_READY_FOR_RECONCILIATION';
  end if;

  insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
  values (
    v_order.courier_id,p_order_id,'cod_remitted',-v_order.total_mad,
    coalesce(nullif(trim(p_note),''),'تم استلام قيمة COD نقداً من المندوب بواسطة JIB Manager')
  );
  update public.orders set payment_status='reconciled' where id=p_order_id;
end;
$$;
revoke all on function public.admin_reconcile_cod(uuid,text) from public, anon;
grant execute on function public.admin_reconcile_cod(uuid,text) to authenticated;

create or replace function public.admin_create_courier_settlement(
  p_courier_id uuid,
  p_period_start date,
  p_period_end date,
  p_note text default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_amount numeric(10,2);
  v_id uuid;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_period_start is null or p_period_end is null
    or p_period_end < p_period_start
    or p_period_end - p_period_start > 14
    or p_period_end > current_date then
    raise exception 'INVALID_SETTLEMENT_PERIOD';
  end if;
  if not exists (select 1 from public.courier_profiles cp where cp.user_id=p_courier_id and cp.is_approved=true) then
    raise exception 'COURIER_NOT_APPROVED';
  end if;
  if exists (
    select 1 from public.courier_settlements cs
    where cs.courier_id=p_courier_id
      and daterange(cs.period_start,cs.period_end,'[]') && daterange(p_period_start,p_period_end,'[]')
  ) then raise exception 'SETTLEMENT_PERIOD_OVERLAPS_EXISTING'; end if;

  select coalesce(sum(l.amount_mad),0) into v_amount
  from public.courier_wallet_ledger l
  where l.courier_id=p_courier_id
    and l.entry_type='delivery_fee_earned'
    and l.created_at >= (p_period_start::timestamp at time zone 'Africa/Casablanca')
    and l.created_at < ((p_period_end + 1)::timestamp at time zone 'Africa/Casablanca');
  if v_amount <= 0 then raise exception 'NO_DELIVERY_EARNINGS_IN_PERIOD'; end if;

  insert into public.courier_settlements(courier_id,period_start,period_end,delivery_earnings_mad,note,created_by)
  values (p_courier_id,p_period_start,p_period_end,v_amount,nullif(trim(p_note),''),(select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.admin_create_courier_settlement(uuid,date,date,text) from public, anon;
grant execute on function public.admin_create_courier_settlement(uuid,date,date,text) to authenticated;

create or replace function public.admin_mark_courier_settlement_paid(p_settlement_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_settlement public.courier_settlements%rowtype;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select * into v_settlement from public.courier_settlements
  where id=p_settlement_id for update;
  if not found then raise exception 'SETTLEMENT_NOT_FOUND'; end if;
  if v_settlement.status <> 'pending' then raise exception 'SETTLEMENT_ALREADY_PROCESSED'; end if;

  insert into public.courier_wallet_ledger(courier_id,entry_type,amount_mad,note)
  values (
    v_settlement.courier_id,'settlement',-v_settlement.delivery_earnings_mad,
    concat('تسوية الفترة ',v_settlement.period_start,' إلى ',v_settlement.period_end,
      case when nullif(trim(p_note),'') is null then '' else concat(' — ',trim(p_note)) end)
  );
  update public.courier_settlements
  set status='paid',paid_by=(select auth.uid()),paid_at=now(),
      note=coalesce(nullif(trim(p_note),''),note)
  where id=p_settlement_id;
end;
$$;
revoke all on function public.admin_mark_courier_settlement_paid(uuid,text) from public, anon;
grant execute on function public.admin_mark_courier_settlement_paid(uuid,text) to authenticated;

create or replace function private.purge_old_location_events()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_deleted bigint;
begin
  delete from public.courier_location_events
  where recorded_at < now() - interval '90 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function private.purge_old_location_events() from public, anon, authenticated;

create or replace function private.expire_stale_couriers()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_expired bigint;
begin
  update public.courier_profiles
  set is_online=false,current_latitude=null,current_longitude=null
  where is_online=true
    and (last_seen_at is null or last_seen_at < now() - interval '60 seconds');
  get diagnostics v_expired = row_count;
  return v_expired;
end;
$$;
revoke all on function private.expire_stale_couriers() from public, anon, authenticated;

-- Least-privilege Data API grants. RLS is enabled before any client-facing grants.
grant usage on schema public to anon, authenticated;
grant select on public.stores,public.store_branches,public.products,public.delivery_settings to anon,authenticated;
grant select on public.profiles,public.admin_users,public.store_members,public.courier_profiles,
  public.orders,public.order_items,public.courier_location_events,public.courier_wallet_ledger,
  public.courier_settlements to authenticated;
grant update (full_name,phone,avatar_url) on public.profiles to authenticated;
grant insert (store_id,name,description,category,price_mad,image_url) on public.products to authenticated;
grant update (name,description,category,price_mad,image_url,is_available) on public.products to authenticated;
grant insert (store_id,name,address,city,latitude,longitude) on public.store_branches to authenticated;
grant update (name,address,city,latitude,longitude,is_open) on public.store_branches to authenticated;
grant update (customer_delivery_fee_mad,delivery_fee_enabled) on public.delivery_settings to authenticated;
grant insert (courier_id,latitude,longitude,accuracy_m) on public.courier_location_events to authenticated;
grant usage,select on sequence public.courier_location_events_id_seq to authenticated;

-- Never let clients directly mutate order prices, status, courier assignment, admin membership,
-- store approval, product approval, courier approval, wallet balances, or role fields.
revoke insert,update,delete on public.orders from anon,authenticated;
revoke insert,update,delete on public.order_items from anon,authenticated;
revoke insert,update,delete on public.admin_users from anon,authenticated;
revoke insert,update,delete on public.store_members from anon,authenticated;
revoke insert,update,delete on public.courier_wallet_ledger from anon,authenticated;
revoke insert,update,delete on public.courier_profiles from anon,authenticated;
revoke delete on public.courier_location_events from anon,authenticated;
revoke update on public.stores from anon,authenticated;
revoke insert,update,delete on public.profiles from anon;
),
  store_id uuid not null references public.stores(id),
  branch_id uuid not null references public.store_branches(id),
  courier_id uuid references auth.users(id),
  status text not null default 'placed' check (status in ('placed','accepted','assigned','picked_up','delivered','cancelled')),
  payment_method text not null default 'cash_on_delivery' check (payment_method = 'cash_on_delivery'),
  payment_status text not null default 'pending' check (payment_status in ('pending','collected','reconciled')),
  delivery_address text not null,
  customer_latitude double precision not null check (customer_latitude between -90 and 90),
  customer_longitude double precision not null check (customer_longitude between -180 and 180),
  estimated_distance_km numeric(8,2) not null check (estimated_distance_km >= 0),
  subtotal_mad numeric(10,2) not null check (subtotal_mad >= 0),
  delivery_fee_mad numeric(10,2) not null check (delivery_fee_mad >= 0),
  total_mad numeric(10,2) not null check (total_mad >= 0),
  courier_fee_mad numeric(10,2) not null check (courier_fee_mad >= 0),
  merchant_accepted_at timestamptz,
  courier_assigned_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_branch_store_match foreign key (branch_id,store_id)
    references public.store_branches(id,store_id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name_snapshot text not null,
  unit_price_mad numeric(10,2) not null check (unit_price_mad > 0),
  quantity integer not null check (quantity between 1 and 50),
  line_total_mad numeric(10,2) not null check (line_total_mad > 0),
  created_at timestamptz not null default now()
);

create table public.courier_location_events (
  id bigint generated always as identity primary key,
  courier_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision,
  recorded_at timestamptz not null default now()
);

create table public.courier_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  courier_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id),
  entry_type text not null check (entry_type in ('delivery_fee_earned','cod_collected','cod_remitted','settlement','adjustment')),
  amount_mad numeric(10,2) not null,
  note text,
  created_at timestamptz not null default now()
);

create table public.courier_settlements (
  id uuid primary key default gen_random_uuid(),
  courier_id uuid not null references auth.users(id),
  period_start date not null,
  period_end date not null,
  delivery_earnings_mad numeric(10,2) not null check (delivery_earnings_mad >= 0),
  status text not null default 'pending' check (status in ('pending','paid')),
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  paid_by uuid references auth.users(id),
  paid_at timestamptz,
  constraint courier_settlement_period_valid check (period_end >= period_start and period_end - period_start <= 14),
  constraint courier_settlement_unique_period unique (courier_id,period_start,period_end)
);

create index stores_status_category_idx on public.stores(status,category);
create index store_branches_store_status_idx on public.store_branches(store_id,status);
create index products_store_status_idx on public.products(store_id,status,is_available);
create index store_members_user_idx on public.store_members(user_id);
create index orders_customer_created_idx on public.orders(customer_id,created_at desc);
create index orders_store_status_idx on public.orders(store_id,status,created_at);
create index orders_courier_status_idx on public.orders(courier_id,status);
create index courier_profiles_dispatch_idx on public.courier_profiles(city,is_approved,is_online,last_seen_at);
create index courier_location_events_courier_time_idx on public.courier_location_events(courier_id,recorded_at desc);
create index courier_ledger_courier_time_idx on public.courier_wallet_ledger(courier_id,created_at desc);

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function private.set_updated_at();
create trigger stores_set_updated_at before update on public.stores
for each row execute function private.set_updated_at();
create trigger branches_set_updated_at before update on public.store_branches
for each row execute function private.set_updated_at();
create trigger products_set_updated_at before update on public.products
for each row execute function private.set_updated_at();
create trigger couriers_set_updated_at before update on public.courier_profiles
for each row execute function private.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles(id,full_name,phone)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'phone','')),'')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created_jib_v2
after insert on auth.users for each row execute function private.handle_new_user();

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_store_member(p_store_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.store_members m
    where m.store_id = p_store_id and m.user_id = (select auth.uid())
  );
$$;

grant usage on schema private to anon, authenticated;
revoke all on function private.is_admin() from public;
revoke all on function private.is_store_member(uuid) from public;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.is_store_member(uuid) to anon, authenticated;

create or replace function private.add_store_owner()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.store_members(store_id,user_id,member_role)
  values (new.id,new.owner_id,'owner')
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.add_store_owner() from public, anon, authenticated;
create trigger stores_add_owner after insert on public.stores
for each row execute function private.add_store_owner();

alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.stores enable row level security;
alter table public.store_members enable row level security;
alter table public.store_branches enable row level security;
alter table public.products enable row level security;
alter table public.courier_profiles enable row level security;
alter table public.delivery_settings enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.courier_location_events enable row level security;
alter table public.courier_wallet_ledger enable row level security;
alter table public.courier_settlements enable row level security;

create policy profiles_read_self_or_admin on public.profiles
for select to authenticated using (id = (select auth.uid()) or (select private.is_admin()));
create policy profiles_update_self on public.profiles
for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy admin_users_read_self_or_admin on public.admin_users
for select to authenticated using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy stores_read_public_or_owner on public.stores
for select to anon, authenticated
using (status = 'approved'
  or owner_id = (select auth.uid())
  or (select private.is_store_member(id))
  or (select private.is_admin()));
create policy stores_insert_owner_pending on public.stores
for insert to authenticated
with check (owner_id = (select auth.uid()) and status = 'pending');
create policy stores_admin_update on public.stores
for update to authenticated using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy store_members_read_self_or_admin on public.store_members
for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy branches_read_approved_or_member on public.store_branches
for select to anon, authenticated
using (
  (status = 'approved' and exists (
    select 1 from public.stores s where s.id = store_id and s.status = 'approved'
  ))
  or (select private.is_store_member(store_id))
  or (select private.is_admin())
);
create policy branches_insert_member on public.store_branches
for insert to authenticated
with check ((select private.is_store_member(store_id)) and status = 'pending');
create policy branches_update_member_or_admin on public.store_branches
for update to authenticated
using ((select private.is_store_member(store_id)) or (select private.is_admin()))
with check ((select private.is_store_member(store_id)) or (select private.is_admin()));

create policy products_read_approved_or_member on public.products
for select to anon, authenticated
using (
  (status = 'approved' and is_available and exists (
    select 1 from public.stores s where s.id = store_id and s.status = 'approved'
  ))
  or (select private.is_store_member(store_id))
  or (select private.is_admin())
);
create policy products_insert_member_pending on public.products
for insert to authenticated
with check ((select private.is_store_member(store_id)) and status = 'pending');
create policy products_update_member_or_admin on public.products
for update to authenticated
using ((select private.is_store_member(store_id)) or (select private.is_admin()))
with check ((select private.is_store_member(store_id)) or (select private.is_admin()));

-- Create the private bucket in Supabase Dashboard > Storage before applying this migration.
-- Bucket ID: jib-courier-kyc; public: off; max size: 5MB; MIME: JPEG, PNG, PDF.

create policy couriers_read_self_or_admin on public.courier_profiles
for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy courier_kyc_storage_owner_upload on storage.objects
for insert to authenticated
with check (
  bucket_id='jib-courier-kyc'
  and (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy courier_kyc_storage_owner_or_admin_read on storage.objects
for select to authenticated
using (
  bucket_id='jib-courier-kyc'
  and ((storage.foldername(name))[1]=(select auth.uid())::text or (select private.is_admin()))
);
create policy courier_kyc_storage_owner_delete on storage.objects
for delete to authenticated
using (
  bucket_id='jib-courier-kyc'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and (
    not exists (select 1 from public.courier_profiles cp where cp.user_id=(select auth.uid()))
    or exists (select 1 from public.courier_profiles cp where cp.user_id=(select auth.uid()) and cp.is_approved=false)
  )
);

create policy delivery_settings_public_read on public.delivery_settings
for select to anon, authenticated using (true);
create policy delivery_settings_admin_update on public.delivery_settings
for update to authenticated using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy orders_read_participants on public.orders
for select to authenticated
using (
  customer_id = (select auth.uid())
  or courier_id = (select auth.uid())
  or (select private.is_store_member(store_id))
  or (select private.is_admin())
);

create policy order_items_read_participant on public.order_items
for select to authenticated
using (exists (
  select 1 from public.orders o where o.id = order_id
));

create policy courier_location_read_self_or_admin on public.courier_location_events
for select to authenticated
using (courier_id = (select auth.uid()) or (select private.is_admin()));
create policy courier_location_insert_online_self on public.courier_location_events
for insert to authenticated
with check (
  courier_id = (select auth.uid())
  and exists (
    select 1 from public.courier_profiles cp
    where cp.user_id = (select auth.uid())
      and cp.is_approved = true and cp.is_online = true
  )
);

create policy courier_ledger_read_self_or_admin on public.courier_wallet_ledger
for select to authenticated
using (courier_id = (select auth.uid()) or (select private.is_admin()));

create policy courier_settlements_read_self_or_admin on public.courier_settlements
for select to authenticated
using (courier_id = (select auth.uid()) or (select private.is_admin()));

-- Store-owner onboarding is an authenticated RPC; a user cannot choose an approved status.
create or replace function public.request_store(
  p_name text,
  p_category text,
  p_description text,
  p_phone text,
  p_city text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_name,''))) < 2 then raise exception 'STORE_NAME_REQUIRED'; end if;
  if p_category not in ('restaurant','cafe','grocery','bakery','pharmacy','retail','other') then
    raise exception 'INVALID_STORE_CATEGORY';
  end if;
  insert into public.stores(owner_id,name,category,description,phone,city,status)
  values ((select auth.uid()),trim(p_name),p_category,nullif(trim(p_description),''),nullif(trim(p_phone),''),coalesce(nullif(trim(p_city),''),'Rabat'),'pending')
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.request_store(text,text,text,text,text) from public, anon;
grant execute on function public.request_store(text,text,text,text,text) to authenticated;

-- Create each order from trusted catalogue prices in one database transaction.
create or replace function public.create_order(
  p_branch_id uuid,
  p_delivery_address text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_items jsonb
)
returns uuid language plpgsql security definer set search_path = ''
as $$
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

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);
  v_courier_fee := case when v_distance <= 5 then 10 when v_distance <= 13 then 20 else 25 end;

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
    insert into public.order_items(order_id,product_id,product_name_snapshot,unit_price_mad,quantity,line_total_mad)
    values (v_order_id,v_product.id,v_product.name,v_product.price_mad,v_qty,v_product.price_mad*v_qty);
    v_subtotal := v_subtotal + (v_product.price_mad*v_qty);
  end loop;

  v_total := v_subtotal + v_delivery_fee;
  update public.orders set subtotal_mad=v_subtotal,total_mad=v_total where id=v_order_id;
  return v_order_id;
end;
$$;
revoke all on function public.create_order(uuid,text,double precision,double precision,jsonb) from public, anon;
grant execute on function public.create_order(uuid,text,double precision,double precision,jsonb) to authenticated;

-- Internal dispatcher: auto-assigns an online, approved courier, never asks for accept/reject.
create or replace function private.auto_dispatch_city(p_city text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_order record;
  v_courier uuid;
  v_count integer := 0;
begin
  for v_order in
    select o.id, o.branch_id, b.latitude, b.longitude
    from public.orders o
    join public.store_branches b on b.id = o.branch_id
    where o.status = 'accepted' and o.courier_id is null and b.city = p_city
    order by o.created_at
    for update of o skip locked
  loop
    v_courier := null;
    select cp.user_id into v_courier
    from public.courier_profiles cp
    where cp.city = p_city and cp.is_approved = true and cp.is_online = true
      and cp.last_seen_at > now() - interval '60 seconds'
      and cp.current_latitude is not null and cp.current_longitude is not null
      and not exists (
        select 1 from public.orders active
        where active.courier_id = cp.user_id
          and active.status in ('assigned','picked_up')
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
      set courier_id=v_courier,status='assigned',courier_assigned_at=now()
      where id=v_order.id and courier_id is null and status='accepted';
      if found then v_count := v_count + 1; end if;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.auto_dispatch_city(text) from public, anon, authenticated;

create or replace function public.merchant_accept_order(p_order_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_city text;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  select b.city into v_city
  from public.orders o
  join public.store_branches b on b.id=o.branch_id
  where o.id=p_order_id and private.is_store_member(o.store_id)
    and o.status='placed'
  for update of o;
  if not found then raise exception 'ORDER_NOT_AVAILABLE_TO_MERCHANT'; end if;
  update public.orders set status='accepted',merchant_accepted_at=now()
  where id=p_order_id and status='placed';
  perform private.auto_dispatch_city(v_city);
  return (select status from public.orders where id=p_order_id);
end;
$$;
revoke all on function public.merchant_accept_order(uuid) from public, anon;
grant execute on function public.merchant_accept_order(uuid) to authenticated;

create or replace function public.courier_set_online(
  p_online boolean,
  p_latitude double precision,
  p_longitude double precision
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_city text;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_online and (p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180) then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  update public.courier_profiles
  set is_online=p_online,
      current_latitude=case when p_online then p_latitude else null end,
      current_longitude=case when p_online then p_longitude else null end,
      last_seen_at=case when p_online then now() else null end
  where user_id=(select auth.uid()) and is_approved=true
  returning city into v_city;
  if not found then raise exception 'COURIER_NOT_APPROVED'; end if;
  if p_online then
    insert into public.courier_location_events(courier_id,latitude,longitude)
    values ((select auth.uid()),p_latitude,p_longitude);
    perform private.auto_dispatch_city(v_city);
  end if;
end;
$$;
revoke all on function public.courier_set_online(boolean,double precision,double precision) from public, anon;
grant execute on function public.courier_set_online(boolean,double precision,double precision) to authenticated;

create or replace function public.courier_heartbeat(
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision default null
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  update public.courier_profiles
  set current_latitude=p_latitude,current_longitude=p_longitude,last_seen_at=now()
  where user_id=(select auth.uid()) and is_approved=true and is_online=true;
  if not found then raise exception 'COURIER_NOT_ONLINE'; end if;
  insert into public.courier_location_events(courier_id,latitude,longitude,accuracy_m)
  values ((select auth.uid()),p_latitude,p_longitude,p_accuracy_m);
end;
$$;
revoke all on function public.courier_heartbeat(double precision,double precision,double precision) from public, anon;
grant execute on function public.courier_heartbeat(double precision,double precision,double precision) to authenticated;

create or replace function public.courier_update_order_status(
  p_order_id uuid,
  p_next_status text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_order public.orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_next_status not in ('picked_up','delivered') then raise exception 'INVALID_COURIER_STATUS'; end if;
  select * into v_order from public.orders
  where id=p_order_id and courier_id=(select auth.uid())
  for update;
  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;

  if v_order.status='assigned' and p_next_status='picked_up' then
    update public.orders set status='picked_up',picked_up_at=now() where id=p_order_id;
  elsif v_order.status='picked_up' and p_next_status='delivered' then
    update public.orders set status='delivered',delivered_at=now(),payment_status='collected' where id=p_order_id;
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

create or replace function public.customer_cancel_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  update public.orders set status='cancelled',cancelled_at=now()
  where id=p_order_id and customer_id=(select auth.uid()) and status='placed';
  if not found then raise exception 'ORDER_NOT_CANCELLABLE'; end if;
end;
$$;
revoke all on function public.customer_cancel_order(uuid) from public, anon;
grant execute on function public.customer_cancel_order(uuid) to authenticated;

create or replace function public.admin_review_store(p_store_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.stores set status=p_status where id=p_store_id;
  if not found then raise exception 'STORE_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_store(uuid,text) from public, anon;
grant execute on function public.admin_review_store(uuid,text) to authenticated;

create or replace function public.admin_review_branch(p_branch_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.store_branches set status=p_status where id=p_branch_id;
  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_branch(uuid,text) from public, anon;
grant execute on function public.admin_review_branch(uuid,text) to authenticated;

create or replace function public.admin_review_product(p_product_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.products set status=p_status where id=p_product_id;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_product(uuid,text) from public, anon;
grant execute on function public.admin_review_product(uuid,text) to authenticated;

create or replace function public.admin_review_courier(
  p_courier_id uuid,
  p_approved boolean,
  p_review_note text default null
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_approved and not exists (
    select 1
    from public.courier_profiles cp
    join storage.objects so
      on so.bucket_id='jib-courier-kyc'
      and so.name=cp.identity_document_path
      and so.owner_id=p_courier_id::text
    where cp.user_id=p_courier_id
      and length(trim(cp.legal_name))>=3
      and cp.identity_document_path like p_courier_id::text || '/%'
  ) then raise exception 'COURIER_KYC_DOCUMENT_REQUIRED'; end if;
  update public.courier_profiles
  set is_approved=p_approved,is_online=false,last_seen_at=null,
      kyc_status=case when p_approved then 'approved' else 'rejected' end,
      kyc_review_note=nullif(trim(p_review_note),''),
      kyc_reviewed_at=now()
  where user_id=p_courier_id;
  if not found then raise exception 'COURIER_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_courier(uuid,boolean,text) from public, anon;
grant execute on function public.admin_review_courier(uuid,boolean,text) to authenticated;

create or replace function public.courier_resubmit_kyc(
  p_legal_name text,
  p_document_path text,
  p_city text,
  p_vehicle_type text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_legal_name,''))) < 3 then raise exception 'LEGAL_NAME_REQUIRED'; end if;
  if p_document_path is null or p_document_path not like v_user::text || '/%' then
    raise exception 'OWN_KYC_DOCUMENT_PATH_REQUIRED';
  end if;
  if not exists (
    select 1 from storage.objects so
    where so.bucket_id='jib-courier-kyc'
      and so.name=p_document_path
      and so.owner_id=v_user::text
  ) then raise exception 'KYC_DOCUMENT_NOT_UPLOADED'; end if;
  if p_vehicle_type not in ('bicycle','motorcycle','car','walk','other') then
    raise exception 'INVALID_VEHICLE_TYPE';
  end if;
  if exists (select 1 from public.courier_profiles cp where cp.user_id=v_user and cp.is_approved=true) then
    raise exception 'COURIER_ALREADY_APPROVED';
  end if;
  insert into public.courier_profiles(
    user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,kyc_reviewed_at,
    city,vehicle_type,is_approved,is_online
  ) values (
    v_user,trim(p_legal_name),p_document_path,'pending',null,null,
    coalesce(nullif(trim(p_city),''),'Rabat'),p_vehicle_type,false,false
  )
  on conflict (user_id) do update set
    legal_name=excluded.legal_name,
    identity_document_path=excluded.identity_document_path,
    kyc_status='pending',kyc_review_note=null,kyc_reviewed_at=null,
    city=excluded.city,vehicle_type=excluded.vehicle_type,is_online=false,last_seen_at=null;
end;
$$;
revoke all on function public.courier_resubmit_kyc(text,text,text,text) from public, anon;
grant execute on function public.courier_resubmit_kyc(text,text,text,text) to authenticated;

create or replace function public.courier_wallet_summary()
returns table (
  total_delivery_earned_mad numeric,
  total_settled_mad numeric,
  delivery_balance_mad numeric,
  cod_held_mad numeric
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  return query
  select
    coalesce(sum(l.amount_mad) filter (where l.entry_type='delivery_fee_earned'),0),
    coalesce(-sum(l.amount_mad) filter (where l.entry_type='settlement'),0),
    coalesce(sum(l.amount_mad) filter (where l.entry_type in ('delivery_fee_earned','settlement')),0),
    coalesce(sum(l.amount_mad) filter (where l.entry_type in ('cod_collected','cod_remitted')),0)
  from public.courier_wallet_ledger l
  where l.courier_id=(select auth.uid());
end;
$$;
revoke all on function public.courier_wallet_summary() from public, anon;
grant execute on function public.courier_wallet_summary() to authenticated;

create or replace function public.admin_reconcile_cod(p_order_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_order public.orders%rowtype;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select * into v_order from public.orders
  where id=p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status<>'delivered' or v_order.payment_status<>'collected' or v_order.courier_id is null then
    raise exception 'COD_NOT_READY_FOR_RECONCILIATION';
  end if;

  insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
  values (
    v_order.courier_id,p_order_id,'cod_remitted',-v_order.total_mad,
    coalesce(nullif(trim(p_note),''),'تم استلام قيمة COD نقداً من المندوب بواسطة JIB Manager')
  );
  update public.orders set payment_status='reconciled' where id=p_order_id;
end;
$$;
revoke all on function public.admin_reconcile_cod(uuid,text) from public, anon;
grant execute on function public.admin_reconcile_cod(uuid,text) to authenticated;

create or replace function public.admin_create_courier_settlement(
  p_courier_id uuid,
  p_period_start date,
  p_period_end date,
  p_note text default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_amount numeric(10,2);
  v_id uuid;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_period_start is null or p_period_end is null
    or p_period_end < p_period_start
    or p_period_end - p_period_start > 14
    or p_period_end > current_date then
    raise exception 'INVALID_SETTLEMENT_PERIOD';
  end if;
  if not exists (select 1 from public.courier_profiles cp where cp.user_id=p_courier_id and cp.is_approved=true) then
    raise exception 'COURIER_NOT_APPROVED';
  end if;
  if exists (
    select 1 from public.courier_settlements cs
    where cs.courier_id=p_courier_id
      and daterange(cs.period_start,cs.period_end,'[]') && daterange(p_period_start,p_period_end,'[]')
  ) then raise exception 'SETTLEMENT_PERIOD_OVERLAPS_EXISTING'; end if;

  select coalesce(sum(l.amount_mad),0) into v_amount
  from public.courier_wallet_ledger l
  where l.courier_id=p_courier_id
    and l.entry_type='delivery_fee_earned'
    and l.created_at >= (p_period_start::timestamp at time zone 'Africa/Casablanca')
    and l.created_at < ((p_period_end + 1)::timestamp at time zone 'Africa/Casablanca');
  if v_amount <= 0 then raise exception 'NO_DELIVERY_EARNINGS_IN_PERIOD'; end if;

  insert into public.courier_settlements(courier_id,period_start,period_end,delivery_earnings_mad,note,created_by)
  values (p_courier_id,p_period_start,p_period_end,v_amount,nullif(trim(p_note),''),(select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.admin_create_courier_settlement(uuid,date,date,text) from public, anon;
grant execute on function public.admin_create_courier_settlement(uuid,date,date,text) to authenticated;

create or replace function public.admin_mark_courier_settlement_paid(p_settlement_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_settlement public.courier_settlements%rowtype;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select * into v_settlement from public.courier_settlements
  where id=p_settlement_id for update;
  if not found then raise exception 'SETTLEMENT_NOT_FOUND'; end if;
  if v_settlement.status <> 'pending' then raise exception 'SETTLEMENT_ALREADY_PROCESSED'; end if;

  insert into public.courier_wallet_ledger(courier_id,entry_type,amount_mad,note)
  values (
    v_settlement.courier_id,'settlement',-v_settlement.delivery_earnings_mad,
    concat('تسوية الفترة ',v_settlement.period_start,' إلى ',v_settlement.period_end,
      case when nullif(trim(p_note),'') is null then '' else concat(' — ',trim(p_note)) end)
  );
  update public.courier_settlements
  set status='paid',paid_by=(select auth.uid()),paid_at=now(),
      note=coalesce(nullif(trim(p_note),''),note)
  where id=p_settlement_id;
end;
$$;
revoke all on function public.admin_mark_courier_settlement_paid(uuid,text) from public, anon;
grant execute on function public.admin_mark_courier_settlement_paid(uuid,text) to authenticated;

create or replace function private.purge_old_location_events()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_deleted bigint;
begin
  delete from public.courier_location_events
  where recorded_at < now() - interval '90 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function private.purge_old_location_events() from public, anon, authenticated;

create or replace function private.expire_stale_couriers()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_expired bigint;
begin
  update public.courier_profiles
  set is_online=false,current_latitude=null,current_longitude=null
  where is_online=true
    and (last_seen_at is null or last_seen_at < now() - interval '60 seconds');
  get diagnostics v_expired = row_count;
  return v_expired;
end;
$$;
revoke all on function private.expire_stale_couriers() from public, anon, authenticated;

-- Least-privilege Data API grants. RLS is enabled before any client-facing grants.
grant usage on schema public to anon, authenticated;
grant select on public.stores,public.store_branches,public.products,public.delivery_settings to anon,authenticated;
grant select on public.profiles,public.admin_users,public.store_members,public.courier_profiles,
  public.orders,public.order_items,public.courier_location_events,public.courier_wallet_ledger,
  public.courier_settlements to authenticated;
grant update (full_name,phone,avatar_url) on public.profiles to authenticated;
grant insert (store_id,name,description,category,price_mad,image_url) on public.products to authenticated;
grant update (name,description,category,price_mad,image_url,is_available) on public.products to authenticated;
grant insert (store_id,name,address,city,latitude,longitude) on public.store_branches to authenticated;
grant update (name,address,city,latitude,longitude,is_open) on public.store_branches to authenticated;
grant update (customer_delivery_fee_mad,delivery_fee_enabled) on public.delivery_settings to authenticated;
grant insert (courier_id,latitude,longitude,accuracy_m) on public.courier_location_events to authenticated;
grant usage,select on sequence public.courier_location_events_id_seq to authenticated;

-- Never let clients directly mutate order prices, status, courier assignment, admin membership,
-- store approval, product approval, courier approval, wallet balances, or role fields.
revoke insert,update,delete on public.orders from anon,authenticated;
revoke insert,update,delete on public.order_items from anon,authenticated;
revoke insert,update,delete on public.admin_users from anon,authenticated;
revoke insert,update,delete on public.store_members from anon,authenticated;
revoke insert,update,delete on public.courier_wallet_ledger from anon,authenticated;
revoke insert,update,delete on public.courier_profiles from anon,authenticated;
revoke delete on public.courier_location_events from anon,authenticated;
revoke update on public.stores from anon,authenticated;
revoke insert,update,delete on public.profiles from anon;
 then raise exception 'CUSTOMER_PHONE_REQUIRED'; end if;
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

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);
  v_courier_fee := case when v_distance <= 5 then 10 when v_distance <= 13 then 20 else 25 end;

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
    insert into public.order_items(order_id,product_id,product_name_snapshot,unit_price_mad,quantity,line_total_mad)
    values (v_order_id,v_product.id,v_product.name,v_product.price_mad,v_qty,v_product.price_mad*v_qty);
    v_subtotal := v_subtotal + (v_product.price_mad*v_qty);
  end loop;

  v_total := v_subtotal + v_delivery_fee;
  update public.orders set subtotal_mad=v_subtotal,total_mad=v_total where id=v_order_id;
  return v_order_id;
end;
$$;
revoke all on function public.create_order(uuid,text,double precision,double precision,jsonb) from public, anon;
grant execute on function public.create_order(uuid,text,double precision,double precision,jsonb) to authenticated;

-- Internal dispatcher: auto-assigns an online, approved courier, never asks for accept/reject.
create or replace function private.auto_dispatch_city(p_city text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_order record;
  v_courier uuid;
  v_count integer := 0;
begin
  for v_order in
    select o.id, o.branch_id, b.latitude, b.longitude
    from public.orders o
    join public.store_branches b on b.id = o.branch_id
    where o.status = 'accepted' and o.courier_id is null and b.city = p_city
    order by o.created_at
    for update of o skip locked
  loop
    v_courier := null;
    select cp.user_id into v_courier
    from public.courier_profiles cp
    where cp.city = p_city and cp.is_approved = true and cp.is_online = true
      and cp.last_seen_at > now() - interval '60 seconds'
      and cp.current_latitude is not null and cp.current_longitude is not null
      and not exists (
        select 1 from public.orders active
        where active.courier_id = cp.user_id
          and active.status in ('assigned','picked_up')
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
      set courier_id=v_courier,status='assigned',courier_assigned_at=now()
      where id=v_order.id and courier_id is null and status='accepted';
      if found then v_count := v_count + 1; end if;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.auto_dispatch_city(text) from public, anon, authenticated;

create or replace function public.merchant_accept_order(p_order_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_city text;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  select b.city into v_city
  from public.orders o
  join public.store_branches b on b.id=o.branch_id
  where o.id=p_order_id and private.is_store_member(o.store_id)
    and o.status='placed'
  for update of o;
  if not found then raise exception 'ORDER_NOT_AVAILABLE_TO_MERCHANT'; end if;
  update public.orders set status='accepted',merchant_accepted_at=now()
  where id=p_order_id and status='placed';
  perform private.auto_dispatch_city(v_city);
  return (select status from public.orders where id=p_order_id);
end;
$$;
revoke all on function public.merchant_accept_order(uuid) from public, anon;
grant execute on function public.merchant_accept_order(uuid) to authenticated;

create or replace function public.courier_set_online(
  p_online boolean,
  p_latitude double precision,
  p_longitude double precision
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_city text;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_online and (p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180) then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  update public.courier_profiles
  set is_online=p_online,
      current_latitude=case when p_online then p_latitude else null end,
      current_longitude=case when p_online then p_longitude else null end,
      last_seen_at=case when p_online then now() else null end
  where user_id=(select auth.uid()) and is_approved=true
  returning city into v_city;
  if not found then raise exception 'COURIER_NOT_APPROVED'; end if;
  if p_online then
    insert into public.courier_location_events(courier_id,latitude,longitude)
    values ((select auth.uid()),p_latitude,p_longitude);
    perform private.auto_dispatch_city(v_city);
  end if;
end;
$$;
revoke all on function public.courier_set_online(boolean,double precision,double precision) from public, anon;
grant execute on function public.courier_set_online(boolean,double precision,double precision) to authenticated;

create or replace function public.courier_heartbeat(
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision default null
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  update public.courier_profiles
  set current_latitude=p_latitude,current_longitude=p_longitude,last_seen_at=now()
  where user_id=(select auth.uid()) and is_approved=true and is_online=true;
  if not found then raise exception 'COURIER_NOT_ONLINE'; end if;
  insert into public.courier_location_events(courier_id,latitude,longitude,accuracy_m)
  values ((select auth.uid()),p_latitude,p_longitude,p_accuracy_m);
end;
$$;
revoke all on function public.courier_heartbeat(double precision,double precision,double precision) from public, anon;
grant execute on function public.courier_heartbeat(double precision,double precision,double precision) to authenticated;

create or replace function public.courier_update_order_status(
  p_order_id uuid,
  p_next_status text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_order public.orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_next_status not in ('picked_up','delivered') then raise exception 'INVALID_COURIER_STATUS'; end if;
  select * into v_order from public.orders
  where id=p_order_id and courier_id=(select auth.uid())
  for update;
  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;

  if v_order.status='assigned' and p_next_status='picked_up' then
    update public.orders set status='picked_up',picked_up_at=now() where id=p_order_id;
  elsif v_order.status='picked_up' and p_next_status='delivered' then
    update public.orders set status='delivered',delivered_at=now(),payment_status='collected' where id=p_order_id;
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

create or replace function public.customer_cancel_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  update public.orders set status='cancelled',cancelled_at=now()
  where id=p_order_id and customer_id=(select auth.uid()) and status='placed';
  if not found then raise exception 'ORDER_NOT_CANCELLABLE'; end if;
end;
$$;
revoke all on function public.customer_cancel_order(uuid) from public, anon;
grant execute on function public.customer_cancel_order(uuid) to authenticated;

create or replace function public.admin_review_store(p_store_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.stores set status=p_status where id=p_store_id;
  if not found then raise exception 'STORE_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_store(uuid,text) from public, anon;
grant execute on function public.admin_review_store(uuid,text) to authenticated;

create or replace function public.admin_review_branch(p_branch_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.store_branches set status=p_status where id=p_branch_id;
  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_branch(uuid,text) from public, anon;
grant execute on function public.admin_review_branch(uuid,text) to authenticated;

create or replace function public.admin_review_product(p_product_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.products set status=p_status where id=p_product_id;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_product(uuid,text) from public, anon;
grant execute on function public.admin_review_product(uuid,text) to authenticated;

create or replace function public.admin_review_courier(
  p_courier_id uuid,
  p_approved boolean,
  p_review_note text default null
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_approved and not exists (
    select 1
    from public.courier_profiles cp
    join storage.objects so
      on so.bucket_id='jib-courier-kyc'
      and so.name=cp.identity_document_path
      and so.owner_id=p_courier_id::text
    where cp.user_id=p_courier_id
      and length(trim(cp.legal_name))>=3
      and cp.identity_document_path like p_courier_id::text || '/%'
  ) then raise exception 'COURIER_KYC_DOCUMENT_REQUIRED'; end if;
  update public.courier_profiles
  set is_approved=p_approved,is_online=false,last_seen_at=null,
      kyc_status=case when p_approved then 'approved' else 'rejected' end,
      kyc_review_note=nullif(trim(p_review_note),''),
      kyc_reviewed_at=now()
  where user_id=p_courier_id;
  if not found then raise exception 'COURIER_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_courier(uuid,boolean,text) from public, anon;
grant execute on function public.admin_review_courier(uuid,boolean,text) to authenticated;

create or replace function public.courier_resubmit_kyc(
  p_legal_name text,
  p_document_path text,
  p_city text,
  p_vehicle_type text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_legal_name,''))) < 3 then raise exception 'LEGAL_NAME_REQUIRED'; end if;
  if p_document_path is null or p_document_path not like v_user::text || '/%' then
    raise exception 'OWN_KYC_DOCUMENT_PATH_REQUIRED';
  end if;
  if not exists (
    select 1 from storage.objects so
    where so.bucket_id='jib-courier-kyc'
      and so.name=p_document_path
      and so.owner_id=v_user::text
  ) then raise exception 'KYC_DOCUMENT_NOT_UPLOADED'; end if;
  if p_vehicle_type not in ('bicycle','motorcycle','car','walk','other') then
    raise exception 'INVALID_VEHICLE_TYPE';
  end if;
  if exists (select 1 from public.courier_profiles cp where cp.user_id=v_user and cp.is_approved=true) then
    raise exception 'COURIER_ALREADY_APPROVED';
  end if;
  insert into public.courier_profiles(
    user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,kyc_reviewed_at,
    city,vehicle_type,is_approved,is_online
  ) values (
    v_user,trim(p_legal_name),p_document_path,'pending',null,null,
    coalesce(nullif(trim(p_city),''),'Rabat'),p_vehicle_type,false,false
  )
  on conflict (user_id) do update set
    legal_name=excluded.legal_name,
    identity_document_path=excluded.identity_document_path,
    kyc_status='pending',kyc_review_note=null,kyc_reviewed_at=null,
    city=excluded.city,vehicle_type=excluded.vehicle_type,is_online=false,last_seen_at=null;
end;
$$;
revoke all on function public.courier_resubmit_kyc(text,text,text,text) from public, anon;
grant execute on function public.courier_resubmit_kyc(text,text,text,text) to authenticated;

create or replace function public.courier_wallet_summary()
returns table (
  total_delivery_earned_mad numeric,
  total_settled_mad numeric,
  delivery_balance_mad numeric,
  cod_held_mad numeric
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  return query
  select
    coalesce(sum(l.amount_mad) filter (where l.entry_type='delivery_fee_earned'),0),
    coalesce(-sum(l.amount_mad) filter (where l.entry_type='settlement'),0),
    coalesce(sum(l.amount_mad) filter (where l.entry_type in ('delivery_fee_earned','settlement')),0),
    coalesce(sum(l.amount_mad) filter (where l.entry_type in ('cod_collected','cod_remitted')),0)
  from public.courier_wallet_ledger l
  where l.courier_id=(select auth.uid());
end;
$$;
revoke all on function public.courier_wallet_summary() from public, anon;
grant execute on function public.courier_wallet_summary() to authenticated;

create or replace function public.admin_reconcile_cod(p_order_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_order public.orders%rowtype;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select * into v_order from public.orders
  where id=p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status<>'delivered' or v_order.payment_status<>'collected' or v_order.courier_id is null then
    raise exception 'COD_NOT_READY_FOR_RECONCILIATION';
  end if;

  insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
  values (
    v_order.courier_id,p_order_id,'cod_remitted',-v_order.total_mad,
    coalesce(nullif(trim(p_note),''),'تم استلام قيمة COD نقداً من المندوب بواسطة JIB Manager')
  );
  update public.orders set payment_status='reconciled' where id=p_order_id;
end;
$$;
revoke all on function public.admin_reconcile_cod(uuid,text) from public, anon;
grant execute on function public.admin_reconcile_cod(uuid,text) to authenticated;

create or replace function public.admin_create_courier_settlement(
  p_courier_id uuid,
  p_period_start date,
  p_period_end date,
  p_note text default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_amount numeric(10,2);
  v_id uuid;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_period_start is null or p_period_end is null
    or p_period_end < p_period_start
    or p_period_end - p_period_start > 14
    or p_period_end > current_date then
    raise exception 'INVALID_SETTLEMENT_PERIOD';
  end if;
  if not exists (select 1 from public.courier_profiles cp where cp.user_id=p_courier_id and cp.is_approved=true) then
    raise exception 'COURIER_NOT_APPROVED';
  end if;
  if exists (
    select 1 from public.courier_settlements cs
    where cs.courier_id=p_courier_id
      and daterange(cs.period_start,cs.period_end,'[]') && daterange(p_period_start,p_period_end,'[]')
  ) then raise exception 'SETTLEMENT_PERIOD_OVERLAPS_EXISTING'; end if;

  select coalesce(sum(l.amount_mad),0) into v_amount
  from public.courier_wallet_ledger l
  where l.courier_id=p_courier_id
    and l.entry_type='delivery_fee_earned'
    and l.created_at >= (p_period_start::timestamp at time zone 'Africa/Casablanca')
    and l.created_at < ((p_period_end + 1)::timestamp at time zone 'Africa/Casablanca');
  if v_amount <= 0 then raise exception 'NO_DELIVERY_EARNINGS_IN_PERIOD'; end if;

  insert into public.courier_settlements(courier_id,period_start,period_end,delivery_earnings_mad,note,created_by)
  values (p_courier_id,p_period_start,p_period_end,v_amount,nullif(trim(p_note),''),(select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.admin_create_courier_settlement(uuid,date,date,text) from public, anon;
grant execute on function public.admin_create_courier_settlement(uuid,date,date,text) to authenticated;

create or replace function public.admin_mark_courier_settlement_paid(p_settlement_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_settlement public.courier_settlements%rowtype;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select * into v_settlement from public.courier_settlements
  where id=p_settlement_id for update;
  if not found then raise exception 'SETTLEMENT_NOT_FOUND'; end if;
  if v_settlement.status <> 'pending' then raise exception 'SETTLEMENT_ALREADY_PROCESSED'; end if;

  insert into public.courier_wallet_ledger(courier_id,entry_type,amount_mad,note)
  values (
    v_settlement.courier_id,'settlement',-v_settlement.delivery_earnings_mad,
    concat('تسوية الفترة ',v_settlement.period_start,' إلى ',v_settlement.period_end,
      case when nullif(trim(p_note),'') is null then '' else concat(' — ',trim(p_note)) end)
  );
  update public.courier_settlements
  set status='paid',paid_by=(select auth.uid()),paid_at=now(),
      note=coalesce(nullif(trim(p_note),''),note)
  where id=p_settlement_id;
end;
$$;
revoke all on function public.admin_mark_courier_settlement_paid(uuid,text) from public, anon;
grant execute on function public.admin_mark_courier_settlement_paid(uuid,text) to authenticated;

create or replace function private.purge_old_location_events()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_deleted bigint;
begin
  delete from public.courier_location_events
  where recorded_at < now() - interval '90 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function private.purge_old_location_events() from public, anon, authenticated;

create or replace function private.expire_stale_couriers()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_expired bigint;
begin
  update public.courier_profiles
  set is_online=false,current_latitude=null,current_longitude=null
  where is_online=true
    and (last_seen_at is null or last_seen_at < now() - interval '60 seconds');
  get diagnostics v_expired = row_count;
  return v_expired;
end;
$$;
revoke all on function private.expire_stale_couriers() from public, anon, authenticated;

-- Least-privilege Data API grants. RLS is enabled before any client-facing grants.
grant usage on schema public to anon, authenticated;
grant select on public.stores,public.store_branches,public.products,public.delivery_settings to anon,authenticated;
grant select on public.profiles,public.admin_users,public.store_members,public.courier_profiles,
  public.orders,public.order_items,public.courier_location_events,public.courier_wallet_ledger,
  public.courier_settlements to authenticated;
grant update (full_name,phone,avatar_url) on public.profiles to authenticated;
grant insert (store_id,name,description,category,price_mad,image_url) on public.products to authenticated;
grant update (name,description,category,price_mad,image_url,is_available) on public.products to authenticated;
grant insert (store_id,name,address,city,latitude,longitude) on public.store_branches to authenticated;
grant update (name,address,city,latitude,longitude,is_open) on public.store_branches to authenticated;
grant update (customer_delivery_fee_mad,delivery_fee_enabled) on public.delivery_settings to authenticated;
grant insert (courier_id,latitude,longitude,accuracy_m) on public.courier_location_events to authenticated;
grant usage,select on sequence public.courier_location_events_id_seq to authenticated;

-- Never let clients directly mutate order prices, status, courier assignment, admin membership,
-- store approval, product approval, courier approval, wallet balances, or role fields.
revoke insert,update,delete on public.orders from anon,authenticated;
revoke insert,update,delete on public.order_items from anon,authenticated;
revoke insert,update,delete on public.admin_users from anon,authenticated;
revoke insert,update,delete on public.store_members from anon,authenticated;
revoke insert,update,delete on public.courier_wallet_ledger from anon,authenticated;
revoke insert,update,delete on public.courier_profiles from anon,authenticated;
revoke delete on public.courier_location_events from anon,authenticated;
revoke update on public.stores from anon,authenticated;
revoke insert,update,delete on public.profiles from anon;
),
  store_id uuid not null references public.stores(id),
  branch_id uuid not null references public.store_branches(id),
  courier_id uuid references auth.users(id),
  status text not null default 'placed' check (status in ('placed','accepted','assigned','picked_up','delivered','cancelled')),
  payment_method text not null default 'cash_on_delivery' check (payment_method = 'cash_on_delivery'),
  payment_status text not null default 'pending' check (payment_status in ('pending','collected','reconciled')),
  delivery_address text not null,
  customer_latitude double precision not null check (customer_latitude between -90 and 90),
  customer_longitude double precision not null check (customer_longitude between -180 and 180),
  estimated_distance_km numeric(8,2) not null check (estimated_distance_km >= 0),
  subtotal_mad numeric(10,2) not null check (subtotal_mad >= 0),
  delivery_fee_mad numeric(10,2) not null check (delivery_fee_mad >= 0),
  total_mad numeric(10,2) not null check (total_mad >= 0),
  courier_fee_mad numeric(10,2) not null check (courier_fee_mad >= 0),
  merchant_accepted_at timestamptz,
  courier_assigned_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_branch_store_match foreign key (branch_id,store_id)
    references public.store_branches(id,store_id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name_snapshot text not null,
  unit_price_mad numeric(10,2) not null check (unit_price_mad > 0),
  quantity integer not null check (quantity between 1 and 50),
  line_total_mad numeric(10,2) not null check (line_total_mad > 0),
  created_at timestamptz not null default now()
);

create table public.courier_location_events (
  id bigint generated always as identity primary key,
  courier_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision,
  recorded_at timestamptz not null default now()
);

create table public.courier_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  courier_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id),
  entry_type text not null check (entry_type in ('delivery_fee_earned','cod_collected','cod_remitted','settlement','adjustment')),
  amount_mad numeric(10,2) not null,
  note text,
  created_at timestamptz not null default now()
);

create table public.courier_settlements (
  id uuid primary key default gen_random_uuid(),
  courier_id uuid not null references auth.users(id),
  period_start date not null,
  period_end date not null,
  delivery_earnings_mad numeric(10,2) not null check (delivery_earnings_mad >= 0),
  status text not null default 'pending' check (status in ('pending','paid')),
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  paid_by uuid references auth.users(id),
  paid_at timestamptz,
  constraint courier_settlement_period_valid check (period_end >= period_start and period_end - period_start <= 14),
  constraint courier_settlement_unique_period unique (courier_id,period_start,period_end)
);

create index stores_status_category_idx on public.stores(status,category);
create index store_branches_store_status_idx on public.store_branches(store_id,status);
create index products_store_status_idx on public.products(store_id,status,is_available);
create index store_members_user_idx on public.store_members(user_id);
create index orders_customer_created_idx on public.orders(customer_id,created_at desc);
create index orders_store_status_idx on public.orders(store_id,status,created_at);
create index orders_courier_status_idx on public.orders(courier_id,status);
create index courier_profiles_dispatch_idx on public.courier_profiles(city,is_approved,is_online,last_seen_at);
create index courier_location_events_courier_time_idx on public.courier_location_events(courier_id,recorded_at desc);
create index courier_ledger_courier_time_idx on public.courier_wallet_ledger(courier_id,created_at desc);

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function private.set_updated_at();
create trigger stores_set_updated_at before update on public.stores
for each row execute function private.set_updated_at();
create trigger branches_set_updated_at before update on public.store_branches
for each row execute function private.set_updated_at();
create trigger products_set_updated_at before update on public.products
for each row execute function private.set_updated_at();
create trigger couriers_set_updated_at before update on public.courier_profiles
for each row execute function private.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles(id,full_name,phone)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'phone','')),'')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created_jib_v2
after insert on auth.users for each row execute function private.handle_new_user();

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_store_member(p_store_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.store_members m
    where m.store_id = p_store_id and m.user_id = (select auth.uid())
  );
$$;

grant usage on schema private to anon, authenticated;
revoke all on function private.is_admin() from public;
revoke all on function private.is_store_member(uuid) from public;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.is_store_member(uuid) to anon, authenticated;

create or replace function private.add_store_owner()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.store_members(store_id,user_id,member_role)
  values (new.id,new.owner_id,'owner')
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.add_store_owner() from public, anon, authenticated;
create trigger stores_add_owner after insert on public.stores
for each row execute function private.add_store_owner();

alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.stores enable row level security;
alter table public.store_members enable row level security;
alter table public.store_branches enable row level security;
alter table public.products enable row level security;
alter table public.courier_profiles enable row level security;
alter table public.delivery_settings enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.courier_location_events enable row level security;
alter table public.courier_wallet_ledger enable row level security;
alter table public.courier_settlements enable row level security;

create policy profiles_read_self_or_admin on public.profiles
for select to authenticated using (id = (select auth.uid()) or (select private.is_admin()));
create policy profiles_update_self on public.profiles
for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy admin_users_read_self_or_admin on public.admin_users
for select to authenticated using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy stores_read_public_or_owner on public.stores
for select to anon, authenticated
using (status = 'approved'
  or owner_id = (select auth.uid())
  or (select private.is_store_member(id))
  or (select private.is_admin()));
create policy stores_insert_owner_pending on public.stores
for insert to authenticated
with check (owner_id = (select auth.uid()) and status = 'pending');
create policy stores_admin_update on public.stores
for update to authenticated using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy store_members_read_self_or_admin on public.store_members
for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy branches_read_approved_or_member on public.store_branches
for select to anon, authenticated
using (
  (status = 'approved' and exists (
    select 1 from public.stores s where s.id = store_id and s.status = 'approved'
  ))
  or (select private.is_store_member(store_id))
  or (select private.is_admin())
);
create policy branches_insert_member on public.store_branches
for insert to authenticated
with check ((select private.is_store_member(store_id)) and status = 'pending');
create policy branches_update_member_or_admin on public.store_branches
for update to authenticated
using ((select private.is_store_member(store_id)) or (select private.is_admin()))
with check ((select private.is_store_member(store_id)) or (select private.is_admin()));

create policy products_read_approved_or_member on public.products
for select to anon, authenticated
using (
  (status = 'approved' and is_available and exists (
    select 1 from public.stores s where s.id = store_id and s.status = 'approved'
  ))
  or (select private.is_store_member(store_id))
  or (select private.is_admin())
);
create policy products_insert_member_pending on public.products
for insert to authenticated
with check ((select private.is_store_member(store_id)) and status = 'pending');
create policy products_update_member_or_admin on public.products
for update to authenticated
using ((select private.is_store_member(store_id)) or (select private.is_admin()))
with check ((select private.is_store_member(store_id)) or (select private.is_admin()));

-- Create the private bucket in Supabase Dashboard > Storage before applying this migration.
-- Bucket ID: jib-courier-kyc; public: off; max size: 5MB; MIME: JPEG, PNG, PDF.

create policy couriers_read_self_or_admin on public.courier_profiles
for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy courier_kyc_storage_owner_upload on storage.objects
for insert to authenticated
with check (
  bucket_id='jib-courier-kyc'
  and (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy courier_kyc_storage_owner_or_admin_read on storage.objects
for select to authenticated
using (
  bucket_id='jib-courier-kyc'
  and ((storage.foldername(name))[1]=(select auth.uid())::text or (select private.is_admin()))
);
create policy courier_kyc_storage_owner_delete on storage.objects
for delete to authenticated
using (
  bucket_id='jib-courier-kyc'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and (
    not exists (select 1 from public.courier_profiles cp where cp.user_id=(select auth.uid()))
    or exists (select 1 from public.courier_profiles cp where cp.user_id=(select auth.uid()) and cp.is_approved=false)
  )
);

create policy delivery_settings_public_read on public.delivery_settings
for select to anon, authenticated using (true);
create policy delivery_settings_admin_update on public.delivery_settings
for update to authenticated using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy orders_read_participants on public.orders
for select to authenticated
using (
  customer_id = (select auth.uid())
  or courier_id = (select auth.uid())
  or (select private.is_store_member(store_id))
  or (select private.is_admin())
);

create policy order_items_read_participant on public.order_items
for select to authenticated
using (exists (
  select 1 from public.orders o where o.id = order_id
));

create policy courier_location_read_self_or_admin on public.courier_location_events
for select to authenticated
using (courier_id = (select auth.uid()) or (select private.is_admin()));
create policy courier_location_insert_online_self on public.courier_location_events
for insert to authenticated
with check (
  courier_id = (select auth.uid())
  and exists (
    select 1 from public.courier_profiles cp
    where cp.user_id = (select auth.uid())
      and cp.is_approved = true and cp.is_online = true
  )
);

create policy courier_ledger_read_self_or_admin on public.courier_wallet_ledger
for select to authenticated
using (courier_id = (select auth.uid()) or (select private.is_admin()));

create policy courier_settlements_read_self_or_admin on public.courier_settlements
for select to authenticated
using (courier_id = (select auth.uid()) or (select private.is_admin()));

-- Store-owner onboarding is an authenticated RPC; a user cannot choose an approved status.
create or replace function public.request_store(
  p_name text,
  p_category text,
  p_description text,
  p_phone text,
  p_city text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_name,''))) < 2 then raise exception 'STORE_NAME_REQUIRED'; end if;
  if p_category not in ('restaurant','cafe','grocery','bakery','pharmacy','retail','other') then
    raise exception 'INVALID_STORE_CATEGORY';
  end if;
  insert into public.stores(owner_id,name,category,description,phone,city,status)
  values ((select auth.uid()),trim(p_name),p_category,nullif(trim(p_description),''),nullif(trim(p_phone),''),coalesce(nullif(trim(p_city),''),'Rabat'),'pending')
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.request_store(text,text,text,text,text) from public, anon;
grant execute on function public.request_store(text,text,text,text,text) to authenticated;

-- Create each order from trusted catalogue prices in one database transaction.
create or replace function public.create_order(
  p_branch_id uuid,
  p_delivery_address text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_items jsonb
)
returns uuid language plpgsql security definer set search_path = ''
as $$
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
  if v_customer_phone is null or length(v_customer_phone)<8 then raise exception 'CUSTOMER_PHONE_REQUIRED'; end if;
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

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);
  v_courier_fee := case when v_distance <= 5 then 10 when v_distance <= 13 then 20 else 25 end;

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
    insert into public.order_items(order_id,product_id,product_name_snapshot,unit_price_mad,quantity,line_total_mad)
    values (v_order_id,v_product.id,v_product.name,v_product.price_mad,v_qty,v_product.price_mad*v_qty);
    v_subtotal := v_subtotal + (v_product.price_mad*v_qty);
  end loop;

  v_total := v_subtotal + v_delivery_fee;
  update public.orders set subtotal_mad=v_subtotal,total_mad=v_total where id=v_order_id;
  return v_order_id;
end;
$$;
revoke all on function public.create_order(uuid,text,double precision,double precision,jsonb) from public, anon;
grant execute on function public.create_order(uuid,text,double precision,double precision,jsonb) to authenticated;

-- Internal dispatcher: auto-assigns an online, approved courier, never asks for accept/reject.
create or replace function private.auto_dispatch_city(p_city text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_order record;
  v_courier uuid;
  v_count integer := 0;
begin
  for v_order in
    select o.id, o.branch_id, b.latitude, b.longitude
    from public.orders o
    join public.store_branches b on b.id = o.branch_id
    where o.status = 'accepted' and o.courier_id is null and b.city = p_city
    order by o.created_at
    for update of o skip locked
  loop
    v_courier := null;
    select cp.user_id into v_courier
    from public.courier_profiles cp
    where cp.city = p_city and cp.is_approved = true and cp.is_online = true
      and cp.last_seen_at > now() - interval '60 seconds'
      and cp.current_latitude is not null and cp.current_longitude is not null
      and not exists (
        select 1 from public.orders active
        where active.courier_id = cp.user_id
          and active.status in ('assigned','picked_up')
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
      set courier_id=v_courier,status='assigned',courier_assigned_at=now()
      where id=v_order.id and courier_id is null and status='accepted';
      if found then v_count := v_count + 1; end if;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.auto_dispatch_city(text) from public, anon, authenticated;

create or replace function public.merchant_accept_order(p_order_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_city text;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  select b.city into v_city
  from public.orders o
  join public.store_branches b on b.id=o.branch_id
  where o.id=p_order_id and private.is_store_member(o.store_id)
    and o.status='placed'
  for update of o;
  if not found then raise exception 'ORDER_NOT_AVAILABLE_TO_MERCHANT'; end if;
  update public.orders set status='accepted',merchant_accepted_at=now()
  where id=p_order_id and status='placed';
  perform private.auto_dispatch_city(v_city);
  return (select status from public.orders where id=p_order_id);
end;
$$;
revoke all on function public.merchant_accept_order(uuid) from public, anon;
grant execute on function public.merchant_accept_order(uuid) to authenticated;

create or replace function public.courier_set_online(
  p_online boolean,
  p_latitude double precision,
  p_longitude double precision
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_city text;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_online and (p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180) then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  update public.courier_profiles
  set is_online=p_online,
      current_latitude=case when p_online then p_latitude else null end,
      current_longitude=case when p_online then p_longitude else null end,
      last_seen_at=case when p_online then now() else null end
  where user_id=(select auth.uid()) and is_approved=true
  returning city into v_city;
  if not found then raise exception 'COURIER_NOT_APPROVED'; end if;
  if p_online then
    insert into public.courier_location_events(courier_id,latitude,longitude)
    values ((select auth.uid()),p_latitude,p_longitude);
    perform private.auto_dispatch_city(v_city);
  end if;
end;
$$;
revoke all on function public.courier_set_online(boolean,double precision,double precision) from public, anon;
grant execute on function public.courier_set_online(boolean,double precision,double precision) to authenticated;

create or replace function public.courier_heartbeat(
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision default null
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  update public.courier_profiles
  set current_latitude=p_latitude,current_longitude=p_longitude,last_seen_at=now()
  where user_id=(select auth.uid()) and is_approved=true and is_online=true;
  if not found then raise exception 'COURIER_NOT_ONLINE'; end if;
  insert into public.courier_location_events(courier_id,latitude,longitude,accuracy_m)
  values ((select auth.uid()),p_latitude,p_longitude,p_accuracy_m);
end;
$$;
revoke all on function public.courier_heartbeat(double precision,double precision,double precision) from public, anon;
grant execute on function public.courier_heartbeat(double precision,double precision,double precision) to authenticated;

create or replace function public.courier_update_order_status(
  p_order_id uuid,
  p_next_status text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_order public.orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_next_status not in ('picked_up','delivered') then raise exception 'INVALID_COURIER_STATUS'; end if;
  select * into v_order from public.orders
  where id=p_order_id and courier_id=(select auth.uid())
  for update;
  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;

  if v_order.status='assigned' and p_next_status='picked_up' then
    update public.orders set status='picked_up',picked_up_at=now() where id=p_order_id;
  elsif v_order.status='picked_up' and p_next_status='delivered' then
    update public.orders set status='delivered',delivered_at=now(),payment_status='collected' where id=p_order_id;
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

create or replace function public.customer_cancel_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  update public.orders set status='cancelled',cancelled_at=now()
  where id=p_order_id and customer_id=(select auth.uid()) and status='placed';
  if not found then raise exception 'ORDER_NOT_CANCELLABLE'; end if;
end;
$$;
revoke all on function public.customer_cancel_order(uuid) from public, anon;
grant execute on function public.customer_cancel_order(uuid) to authenticated;

create or replace function public.admin_review_store(p_store_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.stores set status=p_status where id=p_store_id;
  if not found then raise exception 'STORE_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_store(uuid,text) from public, anon;
grant execute on function public.admin_review_store(uuid,text) to authenticated;

create or replace function public.admin_review_branch(p_branch_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.store_branches set status=p_status where id=p_branch_id;
  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_branch(uuid,text) from public, anon;
grant execute on function public.admin_review_branch(uuid,text) to authenticated;

create or replace function public.admin_review_product(p_product_id uuid,p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'INVALID_REVIEW_STATUS'; end if;
  update public.products set status=p_status where id=p_product_id;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_product(uuid,text) from public, anon;
grant execute on function public.admin_review_product(uuid,text) to authenticated;

create or replace function public.admin_review_courier(
  p_courier_id uuid,
  p_approved boolean,
  p_review_note text default null
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_approved and not exists (
    select 1
    from public.courier_profiles cp
    join storage.objects so
      on so.bucket_id='jib-courier-kyc'
      and so.name=cp.identity_document_path
      and so.owner_id=p_courier_id::text
    where cp.user_id=p_courier_id
      and length(trim(cp.legal_name))>=3
      and cp.identity_document_path like p_courier_id::text || '/%'
  ) then raise exception 'COURIER_KYC_DOCUMENT_REQUIRED'; end if;
  update public.courier_profiles
  set is_approved=p_approved,is_online=false,last_seen_at=null,
      kyc_status=case when p_approved then 'approved' else 'rejected' end,
      kyc_review_note=nullif(trim(p_review_note),''),
      kyc_reviewed_at=now()
  where user_id=p_courier_id;
  if not found then raise exception 'COURIER_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.admin_review_courier(uuid,boolean,text) from public, anon;
grant execute on function public.admin_review_courier(uuid,boolean,text) to authenticated;

create or replace function public.courier_resubmit_kyc(
  p_legal_name text,
  p_document_path text,
  p_city text,
  p_vehicle_type text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_legal_name,''))) < 3 then raise exception 'LEGAL_NAME_REQUIRED'; end if;
  if p_document_path is null or p_document_path not like v_user::text || '/%' then
    raise exception 'OWN_KYC_DOCUMENT_PATH_REQUIRED';
  end if;
  if not exists (
    select 1 from storage.objects so
    where so.bucket_id='jib-courier-kyc'
      and so.name=p_document_path
      and so.owner_id=v_user::text
  ) then raise exception 'KYC_DOCUMENT_NOT_UPLOADED'; end if;
  if p_vehicle_type not in ('bicycle','motorcycle','car','walk','other') then
    raise exception 'INVALID_VEHICLE_TYPE';
  end if;
  if exists (select 1 from public.courier_profiles cp where cp.user_id=v_user and cp.is_approved=true) then
    raise exception 'COURIER_ALREADY_APPROVED';
  end if;
  insert into public.courier_profiles(
    user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,kyc_reviewed_at,
    city,vehicle_type,is_approved,is_online
  ) values (
    v_user,trim(p_legal_name),p_document_path,'pending',null,null,
    coalesce(nullif(trim(p_city),''),'Rabat'),p_vehicle_type,false,false
  )
  on conflict (user_id) do update set
    legal_name=excluded.legal_name,
    identity_document_path=excluded.identity_document_path,
    kyc_status='pending',kyc_review_note=null,kyc_reviewed_at=null,
    city=excluded.city,vehicle_type=excluded.vehicle_type,is_online=false,last_seen_at=null;
end;
$$;
revoke all on function public.courier_resubmit_kyc(text,text,text,text) from public, anon;
grant execute on function public.courier_resubmit_kyc(text,text,text,text) to authenticated;

create or replace function public.courier_wallet_summary()
returns table (
  total_delivery_earned_mad numeric,
  total_settled_mad numeric,
  delivery_balance_mad numeric,
  cod_held_mad numeric
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  return query
  select
    coalesce(sum(l.amount_mad) filter (where l.entry_type='delivery_fee_earned'),0),
    coalesce(-sum(l.amount_mad) filter (where l.entry_type='settlement'),0),
    coalesce(sum(l.amount_mad) filter (where l.entry_type in ('delivery_fee_earned','settlement')),0),
    coalesce(sum(l.amount_mad) filter (where l.entry_type in ('cod_collected','cod_remitted')),0)
  from public.courier_wallet_ledger l
  where l.courier_id=(select auth.uid());
end;
$$;
revoke all on function public.courier_wallet_summary() from public, anon;
grant execute on function public.courier_wallet_summary() to authenticated;

create or replace function public.admin_reconcile_cod(p_order_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_order public.orders%rowtype;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select * into v_order from public.orders
  where id=p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status<>'delivered' or v_order.payment_status<>'collected' or v_order.courier_id is null then
    raise exception 'COD_NOT_READY_FOR_RECONCILIATION';
  end if;

  insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
  values (
    v_order.courier_id,p_order_id,'cod_remitted',-v_order.total_mad,
    coalesce(nullif(trim(p_note),''),'تم استلام قيمة COD نقداً من المندوب بواسطة JIB Manager')
  );
  update public.orders set payment_status='reconciled' where id=p_order_id;
end;
$$;
revoke all on function public.admin_reconcile_cod(uuid,text) from public, anon;
grant execute on function public.admin_reconcile_cod(uuid,text) to authenticated;

create or replace function public.admin_create_courier_settlement(
  p_courier_id uuid,
  p_period_start date,
  p_period_end date,
  p_note text default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_amount numeric(10,2);
  v_id uuid;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_period_start is null or p_period_end is null
    or p_period_end < p_period_start
    or p_period_end - p_period_start > 14
    or p_period_end > current_date then
    raise exception 'INVALID_SETTLEMENT_PERIOD';
  end if;
  if not exists (select 1 from public.courier_profiles cp where cp.user_id=p_courier_id and cp.is_approved=true) then
    raise exception 'COURIER_NOT_APPROVED';
  end if;
  if exists (
    select 1 from public.courier_settlements cs
    where cs.courier_id=p_courier_id
      and daterange(cs.period_start,cs.period_end,'[]') && daterange(p_period_start,p_period_end,'[]')
  ) then raise exception 'SETTLEMENT_PERIOD_OVERLAPS_EXISTING'; end if;

  select coalesce(sum(l.amount_mad),0) into v_amount
  from public.courier_wallet_ledger l
  where l.courier_id=p_courier_id
    and l.entry_type='delivery_fee_earned'
    and l.created_at >= (p_period_start::timestamp at time zone 'Africa/Casablanca')
    and l.created_at < ((p_period_end + 1)::timestamp at time zone 'Africa/Casablanca');
  if v_amount <= 0 then raise exception 'NO_DELIVERY_EARNINGS_IN_PERIOD'; end if;

  insert into public.courier_settlements(courier_id,period_start,period_end,delivery_earnings_mad,note,created_by)
  values (p_courier_id,p_period_start,p_period_end,v_amount,nullif(trim(p_note),''),(select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.admin_create_courier_settlement(uuid,date,date,text) from public, anon;
grant execute on function public.admin_create_courier_settlement(uuid,date,date,text) to authenticated;

create or replace function public.admin_mark_courier_settlement_paid(p_settlement_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_settlement public.courier_settlements%rowtype;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select * into v_settlement from public.courier_settlements
  where id=p_settlement_id for update;
  if not found then raise exception 'SETTLEMENT_NOT_FOUND'; end if;
  if v_settlement.status <> 'pending' then raise exception 'SETTLEMENT_ALREADY_PROCESSED'; end if;

  insert into public.courier_wallet_ledger(courier_id,entry_type,amount_mad,note)
  values (
    v_settlement.courier_id,'settlement',-v_settlement.delivery_earnings_mad,
    concat('تسوية الفترة ',v_settlement.period_start,' إلى ',v_settlement.period_end,
      case when nullif(trim(p_note),'') is null then '' else concat(' — ',trim(p_note)) end)
  );
  update public.courier_settlements
  set status='paid',paid_by=(select auth.uid()),paid_at=now(),
      note=coalesce(nullif(trim(p_note),''),note)
  where id=p_settlement_id;
end;
$$;
revoke all on function public.admin_mark_courier_settlement_paid(uuid,text) from public, anon;
grant execute on function public.admin_mark_courier_settlement_paid(uuid,text) to authenticated;

create or replace function private.purge_old_location_events()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_deleted bigint;
begin
  delete from public.courier_location_events
  where recorded_at < now() - interval '90 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function private.purge_old_location_events() from public, anon, authenticated;

create or replace function private.expire_stale_couriers()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_expired bigint;
begin
  update public.courier_profiles
  set is_online=false,current_latitude=null,current_longitude=null
  where is_online=true
    and (last_seen_at is null or last_seen_at < now() - interval '60 seconds');
  get diagnostics v_expired = row_count;
  return v_expired;
end;
$$;
revoke all on function private.expire_stale_couriers() from public, anon, authenticated;

-- Least-privilege Data API grants. RLS is enabled before any client-facing grants.
grant usage on schema public to anon, authenticated;
grant select on public.stores,public.store_branches,public.products,public.delivery_settings to anon,authenticated;
grant select on public.profiles,public.admin_users,public.store_members,public.courier_profiles,
  public.orders,public.order_items,public.courier_location_events,public.courier_wallet_ledger,
  public.courier_settlements to authenticated;
grant update (full_name,phone,avatar_url) on public.profiles to authenticated;
grant insert (store_id,name,description,category,price_mad,image_url) on public.products to authenticated;
grant update (name,description,category,price_mad,image_url,is_available) on public.products to authenticated;
grant insert (store_id,name,address,city,latitude,longitude) on public.store_branches to authenticated;
grant update (name,address,city,latitude,longitude,is_open) on public.store_branches to authenticated;
grant update (customer_delivery_fee_mad,delivery_fee_enabled) on public.delivery_settings to authenticated;
grant insert (courier_id,latitude,longitude,accuracy_m) on public.courier_location_events to authenticated;
grant usage,select on sequence public.courier_location_events_id_seq to authenticated;

-- Never let clients directly mutate order prices, status, courier assignment, admin membership,
-- store approval, product approval, courier approval, wallet balances, or role fields.
revoke insert,update,delete on public.orders from anon,authenticated;
revoke insert,update,delete on public.order_items from anon,authenticated;
revoke insert,update,delete on public.admin_users from anon,authenticated;
revoke insert,update,delete on public.store_members from anon,authenticated;
revoke insert,update,delete on public.courier_wallet_ledger from anon,authenticated;
revoke insert,update,delete on public.courier_profiles from anon,authenticated;
revoke delete on public.courier_location_events from anon,authenticated;
revoke update on public.stores from anon,authenticated;
revoke insert,update,delete on public.profiles from anon;
