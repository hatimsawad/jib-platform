-- Allow the authenticated JIB manager to record image-rights verification
-- through a narrowly scoped RPC. The caller must be a manager; all supplied
-- product IDs must already have HTTPS image URLs and the evidence must be HTTPS.
create or replace function public.admin_verify_product_image_rights(
  p_product_ids uuid[],
  p_evidence_url text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_updated integer;
begin
  if not coalesce(private.is_admin(), false) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if p_product_ids is null or cardinality(p_product_ids) = 0 then
    raise exception 'PRODUCT_IDS_REQUIRED';
  end if;

  if p_evidence_url is null or p_evidence_url !~ '^https://' then
    raise exception 'HTTPS_IMAGE_RIGHTS_EVIDENCE_REQUIRED';
  end if;

  if exists (
    select 1
    from public.products p
    where p.id = any(p_product_ids)
      and (p.image_url is null or p.image_url !~ '^https://')
  ) then
    raise exception 'ALL_PRODUCTS_MUST_HAVE_HTTPS_IMAGE_URLS';
  end if;

  update public.products p
  set image_rights_status = 'licensed',
      image_rights_evidence = p_evidence_url,
      image_rights_verified_at = now(),
      image_rights_verified_by = auth.uid(),
      updated_at = now()
  where p.id = any(p_product_ids);

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$function$;

revoke all on function public.admin_verify_product_image_rights(uuid[], text) from public;
revoke all on function public.admin_verify_product_image_rights(uuid[], text) from anon;
grant execute on function public.admin_verify_product_image_rights(uuid[], text) to authenticated;
