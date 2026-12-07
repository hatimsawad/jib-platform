-- Harden the manager-only image-rights RPC.
-- Keep it SECURITY INVOKER; rely on the existing admin-aware products UPDATE
-- RLS policy and grant only the columns this operation must change.
alter function public.admin_verify_product_image_rights(uuid[], text) security invoker;

revoke update (image_rights_status, image_rights_evidence, image_rights_verified_at, image_rights_verified_by, updated_at)
on public.products from public, anon;

grant update (image_rights_status, image_rights_evidence, image_rights_verified_at, image_rights_verified_by, updated_at)
on public.products to authenticated;
