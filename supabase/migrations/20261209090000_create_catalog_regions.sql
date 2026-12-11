-- JIB Manager: standalone region directory with admin-only controls.
-- Existing city/area groups are preserved and linked without changing store approval.
create table public.catalog_regions (
  id uuid primary key default gen_random_uuid(),
  city text not null check (length(trim(city)) between 2 and 100),
  name text not null check (length(trim(name)) between 2 and 120),
  is_active boolean not null default true,
  service_enabled boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index catalog_regions_city_name_unique
  on public.catalog_regions (lower(trim(city)), lower(trim(name)));

alter table public.catalog_import_stores
  add column region_id uuid references public.catalog_regions(id) on delete restrict;

-- Seed one region per existing city/area pair; preserve source rows exactly otherwise.
insert into public.catalog_regions(city, name)
select distinct
  coalesce(nullif(trim(city), ''), 'مدينة غير محددة'),
  coalesce(nullif(trim(area), ''), 'منطقة غير محددة')
from public.catalog_import_stores
on conflict (lower(trim(city)), lower(trim(name))) do nothing;

update public.catalog_import_stores s
set region_id = r.id
from public.catalog_regions r
where lower(trim(r.city)) = lower(trim(coalesce(nullif(trim(s.city), ''), 'مدينة غير محددة')))
  and lower(trim(r.name)) = lower(trim(coalesce(nullif(trim(s.area), ''), 'منطقة غير محددة')))
  and s.region_id is null;

create index catalog_import_stores_region_id_idx
  on public.catalog_import_stores(region_id);

alter table public.catalog_regions enable row level security;
revoke all on table public.catalog_regions from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.catalog_regions to authenticated;

create policy catalog_regions_admin_select
  on public.catalog_regions for select to authenticated
  using ((select private.is_admin()));
create policy catalog_regions_admin_insert
  on public.catalog_regions for insert to authenticated
  with check ((select private.is_admin()));
create policy catalog_regions_admin_update
  on public.catalog_regions for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
create policy catalog_regions_admin_delete
  on public.catalog_regions for delete to authenticated
  using ((select private.is_admin()));

-- Extend the existing allowlisted audit snapshot; never record customer or courier location data.
create or replace function private.jib_admin_audit_state(
  p_table_name text,
  p_row jsonb
)
returns jsonb
language sql
immutable
set search_path = ''
as $function$
  select case p_table_name
    when 'stores' then jsonb_strip_nulls(jsonb_build_object(
      'name',p_row->'name','category',p_row->'category','city',p_row->'city','status',p_row->'status'
    ))
    when 'store_branches' then jsonb_strip_nulls(jsonb_build_object(
      'name',p_row->'name','status',p_row->'status','is_open',p_row->'is_open',
      'hours_mode',p_row->'hours_mode','timezone',p_row->'timezone',
      'availability_override',p_row->'availability_override','opening_hours',p_row->'opening_hours'
    ))
    when 'products' then jsonb_strip_nulls(jsonb_build_object(
      'name',p_row->'name','status',p_row->'status','is_available',p_row->'is_available',
      'price_mad',p_row->'price_mad','image_rights_status',p_row->'image_rights_status'
    ))
    when 'catalog_regions' then jsonb_strip_nulls(jsonb_build_object(
      'city',p_row->'city','name',p_row->'name','is_active',p_row->'is_active',
      'service_enabled',p_row->'service_enabled','notes',p_row->'notes'
    ))
    when 'catalog_import_stores' then jsonb_strip_nulls(jsonb_build_object(
      'store_name',p_row->'store_name','approval_status',p_row->'approval_status',
      'partnership_status',p_row->'partnership_status','coverage_status',p_row->'coverage_status',
      'city',p_row->'city','area',p_row->'area','region_id',p_row->'region_id'
    ))
    when 'catalog_import_products' then jsonb_strip_nulls(jsonb_build_object(
      'product_name',p_row->'product_name','approval_status',p_row->'approval_status',
      'jib_price_mad',p_row->'jib_price_mad','price_source_status',p_row->'price_source_status',
      'image_rights_status',p_row->'image_rights_status'
    ))
    when 'courier_profiles' then jsonb_strip_nulls(jsonb_build_object(
      'kyc_status',p_row->'kyc_status','is_approved',p_row->'is_approved',
      'is_online',p_row->'is_online','city',p_row->'city','vehicle_type',p_row->'vehicle_type'
    ))
    when 'delivery_settings' then jsonb_strip_nulls(jsonb_build_object(
      'delivery_fee_enabled',p_row->'delivery_fee_enabled'
    ))
    when 'orders' then jsonb_strip_nulls(jsonb_build_object(
      'status',p_row->'status','payment_status',p_row->'payment_status',
      'courier_id',p_row->'courier_id','total_mad',p_row->'total_mad'
    ))
    when 'courier_settlements' then jsonb_strip_nulls(jsonb_build_object(
      'courier_id',p_row->'courier_id','period_start',p_row->'period_start',
      'period_end',p_row->'period_end','delivery_earnings_mad',p_row->'delivery_earnings_mad',
      'status',p_row->'status','paid_at',p_row->'paid_at'
    ))
    when 'courier_wallet_ledger' then jsonb_strip_nulls(jsonb_build_object(
      'courier_id',p_row->'courier_id','order_id',p_row->'order_id',
      'entry_type',p_row->'entry_type','amount_mad',p_row->'amount_mad'
    ))
    else '{}'::jsonb
  end;
$function$;

drop trigger if exists jib_admin_audit_catalog_regions on public.catalog_regions;
create trigger jib_admin_audit_catalog_regions
after insert or update or delete on public.catalog_regions
for each row execute function private.capture_jib_admin_audit_event();

-- Keep legacy city/area columns aligned when a manager renames a region.
create or replace function private.sync_catalog_region_store_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.city is distinct from old.city or new.name is distinct from old.name then
    update public.catalog_import_stores
       set city = new.city,
           area = new.name
     where region_id = new.id;
  end if;
  return new;
end;
$function$;

revoke all on function private.sync_catalog_region_store_location()
  from public, anon, authenticated, service_role;

drop trigger if exists catalog_region_sync_store_location on public.catalog_regions;
create trigger catalog_region_sync_store_location
after update of city, name on public.catalog_regions
for each row execute function private.sync_catalog_region_store_location();
