-- Require a real private object under the exact branch/product folder before accepting local evidence.
CREATE OR REPLACE FUNCTION public.admin_update_branch_profile(p_branch_id uuid, p_address text, p_city text, p_latitude double precision, p_longitude double precision, p_maps_url text, p_location_source text, p_hours_mode text, p_opening_hours jsonb, p_timezone text, p_consent_contact_name text, p_consent_contact_role text, p_consent_method text, p_consent_recorded_at timestamp with time zone, p_consent_evidence_url text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_consent_path text;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_branch_id is null then raise exception 'BRANCH_REQUIRED'; end if;
  if p_consent_evidence_url like 'storage://%' then
    if p_consent_evidence_url not like 'storage://jib-branch-consents/%' then
      raise exception 'BRANCH_CONSENT_EVIDENCE_PATH_INVALID';
    end if;
    v_consent_path:=substr(p_consent_evidence_url,length('storage://jib-branch-consents/')+1);
    if length(v_consent_path)=0
       or split_part(v_consent_path,'/',1)<>p_branch_id::text
       or position('..' in v_consent_path)>0
       or not exists(
         select 1 from storage.objects
         where bucket_id='jib-branch-consents' and name=v_consent_path
       ) then
      raise exception 'BRANCH_CONSENT_EVIDENCE_NOT_FOUND';
    end if;
  end if;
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
$function$;
CREATE OR REPLACE FUNCTION public.admin_approve_catalog_product_image(p_product_id uuid, p_public_image_url text, p_permission_evidence_url text, p_permission_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_evidence_path text;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_public_image_url is null or p_public_image_url !~ '^https://' then
    raise exception 'PUBLIC_IMAGE_URL_REQUIRED';
  end if;
  if p_permission_evidence_url is null
     or not (
       p_permission_evidence_url ~ '^https://'
       or p_permission_evidence_url like 'storage://jib-branch-consents/%'
     ) then
    raise exception 'IMAGE_PERMISSION_EVIDENCE_REQUIRED';
  end if;
  if p_permission_evidence_url like 'storage://%' then
    if p_permission_evidence_url not like 'storage://jib-branch-consents/%' then
      raise exception 'IMAGE_PERMISSION_EVIDENCE_PATH_INVALID';
    end if;
    v_evidence_path:=substr(p_permission_evidence_url,length('storage://jib-branch-consents/')+1);
    if length(v_evidence_path)=0
       or split_part(v_evidence_path,'/',1)<>p_product_id::text
       or position('..' in v_evidence_path)>0
       or not exists(
         select 1 from storage.objects
         where bucket_id='jib-branch-consents' and name=v_evidence_path
       ) then
      raise exception 'IMAGE_PERMISSION_EVIDENCE_NOT_FOUND';
    end if;
  end if;

  if length(trim(coalesce(p_permission_note,''))) < 8 then
    raise exception 'IMAGE_PERMISSION_NOTE_REQUIRED';
  end if;

  update public.catalog_import_products
  set image_url=p_public_image_url,
      image_rights_status='merchant_supplied',
      image_rights_evidence=p_permission_evidence_url,
      image_rights_verified_at=now(),
      image_rights_verified_by=(select auth.uid()),
      image_permission_note=trim(p_permission_note),
      image_pending_path=null,
      image_pending_uploaded_by=null,
      image_pending_uploaded_at=null
  where id=p_product_id
    and image_pending_path is not null;

  if not found then raise exception 'PENDING_IMAGE_NOT_FOUND'; end if;
end;
$function$;
