-- Staging directory for physical/online branch locations; never customer-visible by itself.
create table if not exists public.catalog_import_branches(
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.catalog_import_batches(id) on delete cascade,
  import_store_id uuid not null references public.catalog_import_stores(id) on delete cascade,
  branch_name text not null,
  branch_type text not null default 'physical' check(branch_type in ('physical','online_only')),
  address text,
  city text,
  latitude double precision,
  longitude double precision,
  maps_url text,
  maps_url_type text not null default 'none' check(maps_url_type in ('none','search_query','place_pin')),
  opening_hours jsonb,
  hours_text text,
  hours_status text not null default 'unknown' check(hours_status in ('unknown','official_today_only','official_weekly','third_party_weekly')),
  hours_observed_at timestamptz,
  phone text,
  source_url text not null,
  source_type text not null check(source_type in ('official_brand_site','official_social_post','google_business_listing','third_party_directory')),
  location_status text not null default 'address_only' check(location_status in ('needs_review','address_only','verified_coordinates')),
  approval_status text not null default 'pending' check(approval_status in ('pending','approved_for_import','rejected')),
  consent_status text not null default 'owner_attested' check(consent_status in ('owner_attested','documented','rejected')),
  consent_contact_name text,
  consent_contact_role text,
  consent_method text,
  consent_recorded_at timestamptz,
  consent_evidence_storage_path text,
  owner_attestation_note text,
  notes text,
  is_ready_for_order boolean generated always as (
    branch_type='physical'
    and latitude is not null and longitude is not null
    and maps_url_type='place_pin'
    and opening_hours is not null
    and hours_status='official_weekly'
    and location_status='verified_coordinates'
    and approval_status='approved_for_import'
    and consent_status='documented'
    and consent_evidence_storage_path is not null
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(batch_id,import_store_id,branch_name)
);
alter table public.catalog_import_branches enable row level security;
drop policy if exists catalog_import_branches_admin_select on public.catalog_import_branches;
create policy catalog_import_branches_admin_select on public.catalog_import_branches
for select to authenticated using((select private.is_admin()));
drop policy if exists catalog_import_branches_admin_insert on public.catalog_import_branches;
create policy catalog_import_branches_admin_insert on public.catalog_import_branches
for insert to authenticated with check((select private.is_admin()));
drop policy if exists catalog_import_branches_admin_update on public.catalog_import_branches;
create policy catalog_import_branches_admin_update on public.catalog_import_branches
for update to authenticated using((select private.is_admin())) with check((select private.is_admin()));
drop policy if exists catalog_import_branches_admin_delete on public.catalog_import_branches;
create policy catalog_import_branches_admin_delete on public.catalog_import_branches
for delete to authenticated using((select private.is_admin()));
grant select,insert,update,delete on public.catalog_import_branches to authenticated;

create index if not exists catalog_import_branches_batch_idx on public.catalog_import_branches(batch_id,import_store_id);
create index if not exists catalog_import_branches_status_idx on public.catalog_import_branches(approval_status,location_status,consent_status);
