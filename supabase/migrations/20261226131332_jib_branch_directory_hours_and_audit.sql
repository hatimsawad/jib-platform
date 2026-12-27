alter table public.catalog_import_branches
  drop constraint if exists catalog_import_branches_hours_status_check;
alter table public.catalog_import_branches
  add constraint catalog_import_branches_hours_status_check
  check(hours_status in ('unknown','official_today_only','official_weekly','third_party_weekly','branch_confirmed'));

alter table public.catalog_import_branches drop column if exists is_ready_for_order;
alter table public.catalog_import_branches
  add column is_ready_for_order boolean generated always as (
    branch_type='physical'
    and latitude is not null and longitude is not null
    and maps_url_type='place_pin'
    and opening_hours is not null
    and hours_status in ('official_weekly','branch_confirmed')
    and location_status='verified_coordinates'
    and approval_status='approved_for_import'
    and consent_status='documented'
    and consent_evidence_storage_path is not null
  ) stored;

drop trigger if exists catalog_import_branches_admin_audit on public.catalog_import_branches;
create trigger catalog_import_branches_admin_audit
after insert or update or delete on public.catalog_import_branches
for each row execute function private.capture_jib_admin_audit_event();
