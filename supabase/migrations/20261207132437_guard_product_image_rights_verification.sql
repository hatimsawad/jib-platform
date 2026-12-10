
create or replace function private.guard_product_image_rights()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_is_admin boolean := coalesce(private.is_admin(),false);
begin
  if tg_op='INSERT' and not v_is_admin then
    if new.image_rights_status <> 'original_required'
      or new.image_rights_evidence is not null
      or new.image_rights_verified_at is not null
      or new.image_rights_verified_by is not null then
      raise exception 'ADMIN_REQUIRED: only a JIB manager can verify product image rights';
    end if;
  elsif tg_op='UPDATE' and not v_is_admin then
    if new.image_rights_status is distinct from old.image_rights_status
      or new.image_rights_evidence is distinct from old.image_rights_evidence
      or new.image_rights_verified_at is distinct from old.image_rights_verified_at
      or new.image_rights_verified_by is distinct from old.image_rights_verified_by then
      raise exception 'ADMIN_REQUIRED: only a JIB manager can verify product image rights';
    end if;
  end if;

  if new.image_rights_status in ('merchant_supplied','licensed') then
    if new.image_url is null
      or new.image_url !~ '^https://'
      or new.image_rights_evidence is null
      or new.image_rights_evidence !~ '^https://'
      or new.image_rights_verified_at is null
      or new.image_rights_verified_by is null then
      raise exception 'IMAGE_RIGHTS_EVIDENCE_REQUIRED';
    end if;
    if v_is_admin and new.image_rights_verified_by is distinct from auth.uid() then
      raise exception 'IMAGE_RIGHTS_VERIFIER_MISMATCH';
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_product_image_rights() from public, anon, authenticated;

drop trigger if exists guard_product_image_rights on public.products;
create trigger guard_product_image_rights
before insert or update on public.products
for each row execute function private.guard_product_image_rights();

alter table public.products
  drop constraint if exists products_image_rights_evidence_check;
alter table public.products
  add constraint products_image_rights_evidence_check
  check (
    image_rights_status='original_required'
    or (
      image_url is not null and image_url ~ '^https://'
      and image_rights_evidence is not null and image_rights_evidence ~ '^https://'
      and image_rights_verified_at is not null
      and image_rights_verified_by is not null
    )
  );

alter table public.catalog_import_products
  drop constraint if exists catalog_import_products_image_rights_evidence_check;
alter table public.catalog_import_products
  add constraint catalog_import_products_image_rights_evidence_check
  check (
    image_rights_status='original_required'
    or (
      image_url is not null and image_url ~ '^https://'
      and image_rights_evidence is not null and image_rights_evidence ~ '^https://'
      and image_rights_verified_at is not null
      and image_rights_verified_by is not null
    )
  );
