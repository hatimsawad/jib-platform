-- Test-only catalogue image storage. Pending images are private; approved images are public.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('jib-catalog-pending','jib-catalog-pending',false,5242880,array['image/webp']),
 ('jib-catalog-approved','jib-catalog-approved',true,5242880,array['image/webp'])
on conflict(id) do update
set public=excluded.public,
    file_size_limit=excluded.file_size_limit,
    allowed_mime_types=excluded.allowed_mime_types;

alter table public.catalog_import_products
  add column if not exists image_pending_path text,
  add column if not exists image_pending_uploaded_at timestamptz,
  add column if not exists image_pending_uploaded_by uuid references auth.users(id) on delete set null,
  add column if not exists image_permission_note text;

comment on column public.catalog_import_products.image_pending_path is
 'Private pending WebP image path; not customer visible until permission evidence and manager approval.';
comment on column public.catalog_import_products.image_permission_note is
 'Manager-entered note identifying the merchant permission evidence for this image.';

drop policy if exists jib_catalog_pending_admin_select on storage.objects;
create policy jib_catalog_pending_admin_select
on storage.objects for select to authenticated
using(bucket_id='jib-catalog-pending' and (select private.is_admin()));

drop policy if exists jib_catalog_pending_admin_insert on storage.objects;
create policy jib_catalog_pending_admin_insert
on storage.objects for insert to authenticated
with check(bucket_id='jib-catalog-pending' and (select private.is_admin()));

drop policy if exists jib_catalog_pending_admin_update on storage.objects;
create policy jib_catalog_pending_admin_update
on storage.objects for update to authenticated
using(bucket_id='jib-catalog-pending' and (select private.is_admin()))
with check(bucket_id='jib-catalog-pending' and (select private.is_admin()));

drop policy if exists jib_catalog_pending_admin_delete on storage.objects;
create policy jib_catalog_pending_admin_delete
on storage.objects for delete to authenticated
using(bucket_id='jib-catalog-pending' and (select private.is_admin()));

drop policy if exists jib_catalog_approved_public_select on storage.objects;
create policy jib_catalog_approved_public_select
on storage.objects for select to anon,authenticated
using(bucket_id='jib-catalog-approved');

drop policy if exists jib_catalog_approved_admin_insert on storage.objects;
create policy jib_catalog_approved_admin_insert
on storage.objects for insert to authenticated
with check(bucket_id='jib-catalog-approved' and (select private.is_admin()));

drop policy if exists jib_catalog_approved_admin_update on storage.objects;
create policy jib_catalog_approved_admin_update
on storage.objects for update to authenticated
using(bucket_id='jib-catalog-approved' and (select private.is_admin()))
with check(bucket_id='jib-catalog-approved' and (select private.is_admin()));

drop policy if exists jib_catalog_approved_admin_delete on storage.objects;
create policy jib_catalog_approved_admin_delete
on storage.objects for delete to authenticated
using(bucket_id='jib-catalog-approved' and (select private.is_admin()));

create or replace function public.admin_approve_catalog_product_image(
  p_product_id uuid,
  p_public_image_url text,
  p_permission_evidence_url text,
  p_permission_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $approve$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_public_image_url is null or p_public_image_url !~ '^https://' then
    raise exception 'PUBLIC_IMAGE_URL_REQUIRED';
  end if;
  if p_permission_evidence_url is null or p_permission_evidence_url !~ '^https://' then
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
$approve$;

revoke all on function public.admin_approve_catalog_product_image(uuid,text,text,text) from public,anon;
grant execute on function public.admin_approve_catalog_product_image(uuid,text,text,text) to authenticated;
