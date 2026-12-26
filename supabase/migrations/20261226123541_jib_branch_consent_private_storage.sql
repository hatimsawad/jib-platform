-- Private branch-consent evidence storage for the JIB manager.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values(
  'jib-branch-consents','jib-branch-consents',false,5242880,
  array['image/jpeg','image/png','image/webp','application/pdf']
)
on conflict(id) do update set
  public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists jib_branch_consents_admin_manage on storage.objects;
create policy jib_branch_consents_admin_manage
on storage.objects for all to authenticated
using(bucket_id='jib-branch-consents' and (select private.is_admin()))
with check(bucket_id='jib-branch-consents' and (select private.is_admin()));

create or replace function public.admin_update_branch_profile(
  p_branch_id uuid,p_address text,p_city text,p_latitude double precision,p_longitude double precision,
  p_maps_url text,p_location_source text,p_hours_mode text,p_opening_hours jsonb,p_timezone text,
  p_consent_contact_name text,p_consent_contact_role text,p_consent_method text,
  p_consent_recorded_at timestamptz,p_consent_evidence_url text
)
returns void
language plpgsql
security definer
set search_path = ''
as $branch$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_branch_id is null then raise exception 'BRANCH_REQUIRED'; end if;
  if p_location_source='test_fixture' and not exists(
    select 1 from public.store_branches b
    join public.stores s on s.id=b.store_id
    where b.id=p_branch_id and position('TEST' in upper(b.name))>0 and position('TEST' in upper(s.name))>0
  ) then raise exception 'TEST_FIXTURE_LOCATION_SOURCE_NOT_ALLOWED'; end if;
  if length(trim(coalesce(p_address,'')))<5 or length(trim(coalesce(p_city,'')))<2 then
    raise exception 'BRANCH_ADDRESS_AND_CITY_REQUIRED';
  end if;
  if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'BRANCH_COORDINATES_REQUIRED';
  end if;
  if p_location_source not in ('gps','google_maps','manual','test_fixture') then raise exception 'BRANCH_LOCATION_SOURCE_REQUIRED'; end if;
  if p_hours_mode not in ('automatic','always_open','manual') then raise exception 'BRANCH_HOURS_MODE_INVALID'; end if;
  if p_opening_hours is null or jsonb_typeof(p_opening_hours)<>'object' then raise exception 'BRANCH_OPENING_HOURS_REQUIRED'; end if;
  if coalesce(trim(p_timezone),'')='' then raise exception 'BRANCH_TIMEZONE_REQUIRED'; end if;

  update public.store_branches
  set address=trim(p_address),
      city=trim(p_city),
      latitude=p_latitude,
      longitude=p_longitude,
      maps_url=nullif(trim(coalesce(p_maps_url,'')),''),
      location_source=p_location_source,
      hours_mode=p_hours_mode,
      opening_hours=p_opening_hours,
      timezone=trim(p_timezone),
      consent_contact_name=nullif(trim(coalesce(p_consent_contact_name,'')),''),
      consent_contact_role=nullif(trim(coalesce(p_consent_contact_role,'')),''),
      consent_method=nullif(trim(coalesce(p_consent_method,'')),''),
      consent_recorded_at=p_consent_recorded_at,
      consent_evidence_url=nullif(trim(coalesce(p_consent_evidence_url,'')),''),
      consent_status=case
        when p_location_source='test_fixture' then 'test_fixture'
        when p_consent_evidence_url like 'https://%'
          or p_consent_evidence_url like 'storage://jib-branch-consents/%' then 'documented'
        else 'merchant_confirmed'
      end
  where id=p_branch_id;
  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
end;
$branch$;

revoke all on function public.admin_update_branch_profile(uuid,text,text,double precision,double precision,text,text,text,jsonb,text,text,text,text,timestamptz,text) from public,anon;
grant execute on function public.admin_update_branch_profile(uuid,text,text,double precision,double precision,text,text,text,jsonb,text,text,text,text,timestamptz,text) to authenticated;
