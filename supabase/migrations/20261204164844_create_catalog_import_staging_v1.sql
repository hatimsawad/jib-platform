-- JIB catalog import staging: competitor research is kept separate from the live customer catalogue.
-- Only administrators can read or edit these tables. Nothing here is visible in the customer app.

create table public.catalog_import_batches (
  id uuid primary key default gen_random_uuid(),
  source_app text not null check (source_app in ('dish','livry','glovo','yassir','kooul')),
  city_scope text not null default 'Rabat, Salé, Témara',
  source_url text not null,
  completeness text not null default 'partial' check (completeness in ('partial','category_only','store_list','product_samples','merchant_export')),
  notes text,
  created_at timestamptz not null default now(),
  unique (source_app, city_scope, source_url)
);

create table public.catalog_import_stores (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.catalog_import_batches(id) on delete cascade,
  external_key text not null,
  store_name text not null check (length(trim(store_name)) between 2 and 160),
  category text,
  city text,
  area text,
  source_url text not null,
  evidence text,
  coverage_status text not null default 'unverified' check (coverage_status in ('verified_listing','brand_list_only','unverified')),
  partnership_status text not null default 'unverified' check (partnership_status in ('unverified','contacted','authorized','declined')),
  approval_status text not null default 'pending' check (approval_status in ('pending','approved_for_import','rejected')),
  created_at timestamptz not null default now(),
  unique (batch_id, external_key)
);

create table public.catalog_import_products (
  id uuid primary key default gen_random_uuid(),
  import_store_id uuid not null references public.catalog_import_stores(id) on delete cascade,
  external_key text not null,
  product_name text not null check (length(trim(product_name)) between 2 and 180),
  category text,
  observed_price_mad numeric(10,2) check (observed_price_mad is null or observed_price_mad > 0),
  observed_at timestamptz not null default now(),
  source_url text not null,
  price_source_status text not null default 'public_listing' check (price_source_status in ('public_listing','not_public','merchant_confirmed')),
  jib_price_mad numeric(10,2) check (jib_price_mad is null or jib_price_mad > 0),
  image_url text,
  image_rights_status text not null default 'original_required' check (image_rights_status in ('original_required','licensed','merchant_supplied')),
  approval_status text not null default 'pending' check (approval_status in ('pending','approved_for_import','rejected')),
  created_at timestamptz not null default now(),
  unique (import_store_id, external_key)
);

create index catalog_import_stores_batch_idx on public.catalog_import_stores(batch_id);
create index catalog_import_products_store_idx on public.catalog_import_products(import_store_id);
create index catalog_import_products_status_idx on public.catalog_import_products(approval_status);

alter table public.catalog_import_batches enable row level security;
alter table public.catalog_import_stores enable row level security;
alter table public.catalog_import_products enable row level security;

create policy catalog_import_batches_admin_select
on public.catalog_import_batches for select to authenticated
using ((select private.is_admin()));

create policy catalog_import_batches_admin_insert
on public.catalog_import_batches for insert to authenticated
with check ((select private.is_admin()));

create policy catalog_import_batches_admin_update
on public.catalog_import_batches for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy catalog_import_stores_admin_select
on public.catalog_import_stores for select to authenticated
using ((select private.is_admin()));

create policy catalog_import_stores_admin_insert
on public.catalog_import_stores for insert to authenticated
with check ((select private.is_admin()));

create policy catalog_import_stores_admin_update
on public.catalog_import_stores for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy catalog_import_products_admin_select
on public.catalog_import_products for select to authenticated
using ((select private.is_admin()));

create policy catalog_import_products_admin_insert
on public.catalog_import_products for insert to authenticated
with check ((select private.is_admin()));

create policy catalog_import_products_admin_update
on public.catalog_import_products for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

grant select, insert, update on public.catalog_import_batches to authenticated;
grant select, insert, update on public.catalog_import_stores to authenticated;
grant select, insert, update on public.catalog_import_products to authenticated;
