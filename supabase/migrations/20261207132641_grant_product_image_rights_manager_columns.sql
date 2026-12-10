
grant select (
  image_rights_status,
  image_rights_evidence,
  image_rights_verified_at,
  image_rights_verified_by
) on table public.products to authenticated;

grant update (
  image_rights_status,
  image_rights_evidence,
  image_rights_verified_at,
  image_rights_verified_by
) on table public.products to authenticated;
