
create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end; $$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text unique,
  avatar_url text,
  role text not null default 'customer' check (role in ('customer','merchant','courier','admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references public.profiles(id) on delete set null,
  name text not null,
  description text,
  category text not null,
  logo_url text,
  cover_url text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  is_open boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.store_branches (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  address text not null,
  city text not null default 'Rabat',
  latitude double precision,
  longitude double precision,
  phone text,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint branch_latitude_range check (latitude is null or latitude between -90 and 90),
  constraint branch_longitude_range check (longitude is null or longitude between -180 and 180)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  description text,
  image_url text,
  price_mad numeric(10,2) not null check (price_mad >= 0),
  is_available boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.courier_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  vehicle_type text,
  verification_status text not null default 'pending' check (verification_status in ('pending','approved','rejected','suspended')),
  is_on_duty boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number bigint generated always as identity unique,
  customer_user_id uuid not null references public.profiles(id),
  store_id uuid not null references public.stores(id),
  branch_id uuid references public.store_branches(id),
  courier_user_id uuid references public.courier_profiles(user_id),
  status text not null default 'placed' check (status in ('placed','confirmed','preparing','ready','assigned','picked_up','delivered','cancelled')),
  payment_method text not null default 'cash_on_delivery' check (payment_method in ('cash_on_delivery')),
  payment_status text not null default 'pending' check (payment_status in ('pending','collected','settled','refunded')),
  subtotal_mad numeric(10,2) not null default 0 check (subtotal_mad >= 0),
  delivery_fee_mad numeric(10,2) not null default 0 check (delivery_fee_mad >= 0),
  total_mad numeric(10,2) not null default 0 check (total_mad >= 0),
  delivery_address text not null,
  delivery_latitude double precision,
  delivery_longitude double precision,
  customer_note text,
  placed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name_snapshot text not null,
  unit_price_mad numeric(10,2) not null check (unit_price_mad >= 0),
  quantity integer not null check (quantity > 0),
  line_total_mad numeric(10,2) not null check (line_total_mad >= 0),
  created_at timestamptz not null default now()
);

create table public.courier_location_events (
  id bigint generated always as identity primary key,
  courier_user_id uuid not null references public.courier_profiles(user_id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  recorded_at timestamptz not null default now()
);

create table public.courier_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  courier_user_id uuid not null references public.courier_profiles(user_id),
  order_id uuid references public.orders(id),
  entry_type text not null check (entry_type in ('delivery_earning','adjustment','payout')),
  amount_mad numeric(10,2) not null,
  note text,
  created_at timestamptz not null default now()
);

create index stores_status_category_idx on public.stores(status, category);
create index branches_store_active_idx on public.store_branches(store_id, is_active);
create index products_store_available_idx on public.products(store_id, is_available);
create index orders_customer_placed_idx on public.orders(customer_user_id, placed_at desc);
create index orders_store_status_idx on public.orders(store_id, status);
create index orders_courier_status_idx on public.orders(courier_user_id, status);
create index order_items_order_idx on public.order_items(order_id);
create index courier_locations_user_time_idx on public.courier_location_events(courier_user_id, recorded_at desc);
create index courier_ledger_user_time_idx on public.courier_wallet_ledger(courier_user_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['profiles','stores','store_branches','products','courier_profiles','orders','order_items','courier_location_events','courier_wallet_ledger']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy "profiles_read_self" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles_update_self_safe" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "stores_read_approved" on public.stores for select to anon, authenticated using (status = 'approved');
create policy "stores_read_own" on public.stores for select to authenticated using (owner_user_id = (select auth.uid()));

create policy "branches_read_approved_store" on public.store_branches for select to anon, authenticated using (
  is_active and exists (select 1 from public.stores s where s.id = store_id and s.status = 'approved')
);
create policy "branches_read_owned_store" on public.store_branches for select to authenticated using (
  exists (select 1 from public.stores s where s.id = store_id and s.owner_user_id = (select auth.uid()))
);

create policy "products_read_approved_store" on public.products for select to anon, authenticated using (
  is_available and exists (select 1 from public.stores s where s.id = store_id and s.status = 'approved')
);
create policy "products_read_owned_store" on public.products for select to authenticated using (
  exists (select 1 from public.stores s where s.id = store_id and s.owner_user_id = (select auth.uid()))
);

create policy "courier_profile_read_self" on public.courier_profiles for select to authenticated using (user_id = (select auth.uid()));

create policy "orders_customer_read_own" on public.orders for select to authenticated using (customer_user_id = (select auth.uid()));
create policy "orders_customer_create_own" on public.orders for insert to authenticated with check (
  customer_user_id = (select auth.uid()) and status = 'placed' and courier_user_id is null
);
create policy "orders_store_owner_read" on public.orders for select to authenticated using (
  exists (select 1 from public.stores s where s.id = store_id and s.owner_user_id = (select auth.uid()))
);
create policy "orders_assigned_courier_read" on public.orders for select to authenticated using (courier_user_id = (select auth.uid()));

create policy "order_items_customer_read" on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and o.customer_user_id = (select auth.uid()))
);
create policy "order_items_customer_create" on public.order_items for insert to authenticated with check (
  exists (select 1 from public.orders o where o.id = order_id and o.customer_user_id = (select auth.uid()) and o.status = 'placed')
);
create policy "order_items_store_owner_read" on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o join public.stores s on s.id = o.store_id where o.id = order_id and s.owner_user_id = (select auth.uid()))
);

create policy "courier_location_self_read" on public.courier_location_events for select to authenticated using (courier_user_id = (select auth.uid()));
create policy "courier_location_self_insert" on public.courier_location_events for insert to authenticated with check (courier_user_id = (select auth.uid()));

create policy "courier_ledger_self_read" on public.courier_wallet_ledger for select to authenticated using (courier_user_id = (select auth.uid()));

create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger stores_updated_at before update on public.stores for each row execute function public.set_updated_at();
create trigger branches_updated_at before update on public.store_branches for each row execute function public.set_updated_at();
create trigger products_updated_at before update on public.products for each row execute function public.set_updated_at();
create trigger courier_profiles_updated_at before update on public.courier_profiles for each row execute function public.set_updated_at();
create trigger orders_updated_at before update on public.orders for each row execute function public.set_updated_at();
