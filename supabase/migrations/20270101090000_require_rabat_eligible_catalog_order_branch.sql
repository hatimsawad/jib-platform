-- Enforce the customer-facing branch-selection contract at the database boundary.
-- Test database migration: require one ready, physical Rabat branch of the requested brand.

create or replace function public.enforce_catalog_order_branch_eligibility()
returns trigger
language plpgsql
security invoker
set search_path to ''
as $function$
declare
  v_branch public.catalog_import_branches%rowtype;
  v_branch_store public.catalog_import_stores%rowtype;
  v_order_brand_key text;
  v_branch_brand_key text;
  v_branch_city text;
begin
  if new.import_branch_id is null then
    raise exception using errcode = '23514', message = 'ELIGIBLE_BRANCH_REQUIRED';
  end if;

  select b.* into v_branch
  from public.catalog_import_branches b
  where b.id = new.import_branch_id
  for share;

  if not found then
    raise exception using errcode = '23514', message = 'CATALOG_BRANCH_NOT_ORDERABLE';
  end if;

  select s.* into v_branch_store
  from public.catalog_import_stores s
  where s.id = v_branch.import_store_id
    and s.approval_status = 'approved_for_import'
  for share;

  if not found then
    raise exception using errcode = '23514', message = 'CATALOG_BRANCH_STORE_NOT_AVAILABLE';
  end if;

  v_branch_city := lower(trim(coalesce(nullif(v_branch.city, ''), v_branch_store.city, '')));
  if v_branch.branch_type <> 'physical'
     or v_branch.approval_status <> 'approved_for_import'
     or v_branch_city not in ('rabat', 'الرباط')
     or v_branch.latitude is null
     or v_branch.longitude is null
     or v_branch.latitude not between -90 and 90
     or v_branch.longitude not between -180 and 180
     or v_branch.location_status <> 'verified_coordinates'
     or v_branch.maps_url_type <> 'place_pin'
     or v_branch.opening_hours is null
     or v_branch.hours_status not in ('official_weekly', 'branch_confirmed')
     or v_branch.consent_status <> 'documented'
     or v_branch.consent_evidence_storage_path is null
     or not coalesce(v_branch.is_ready_for_order, false) then
    raise exception using errcode = '23514', message = 'CATALOG_BRANCH_NOT_ORDERABLE';
  end if;

  select lower(regexp_replace(
    case when s.external_key like 'branch:%'
      then split_part(s.store_name, ' - ', 1)
      else s.store_name end,
    '[^[:alnum:]]', '', 'g'
  )) into v_order_brand_key
  from public.catalog_import_stores s
  where s.id = new.import_store_id
    and s.approval_status = 'approved_for_import'
  for share;

  select lower(regexp_replace(
    case when v_branch_store.external_key like 'branch:%'
      then split_part(v_branch_store.store_name, ' - ', 1)
      else v_branch_store.store_name end,
    '[^[:alnum:]]', '', 'g'
  )) into v_branch_brand_key;

  if v_order_brand_key is null
     or v_branch_brand_key is null
     or v_order_brand_key <> v_branch_brand_key then
    raise exception using errcode = '23514', message = 'CATALOG_BRANCH_BRAND_MISMATCH';
  end if;

  return new;
end;
$function$;

revoke all on function public.enforce_catalog_order_branch_eligibility() from public, anon, authenticated;

drop trigger if exists trg_catalog_order_branch_eligibility on public.catalog_order_requests;

create trigger trg_catalog_order_branch_eligibility
before insert or update of import_branch_id, import_store_id
on public.catalog_order_requests
for each row
execute function public.enforce_catalog_order_branch_eligibility();
