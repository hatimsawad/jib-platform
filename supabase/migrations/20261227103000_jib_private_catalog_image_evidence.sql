-- Accept private, manager-only image permission evidence paths as well as external HTTPS URLs.
CREATE OR REPLACE FUNCTION public.admin_approve_catalog_product_image(p_product_id uuid, p_public_image_url text, p_permission_evidence_url text, p_permission_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
