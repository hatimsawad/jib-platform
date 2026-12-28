-- JIB test-only catalog duplicate prevention.
-- Prevent repeated brands/products/branches/options at import time and
-- enforce normalized uniqueness for operational customer catalog entities.
-- Existing rows are preserved; this migration does not merge or delete data.

create or replace function private.prevent_catalog_import_duplicates()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_brand_key text;
  v_product_key text;
begin
  if tg_table_name = 'catalog_import_stores' then
    if exists (
      select 1 from public.catalog_import_stores s
      where s.id is distinct from new.id
        and lower(regexp_replace(trim(coalesce(s.store_name, '')), '\s+', ' ', 'g'))
            = lower(regexp_replace(trim(coalesce(new.store_name, '')), '\s+', ' ', 'g'))
    ) then
      raise exception using errcode = '23505', message = 'DUPLICATE_CATALOG_BRAND';
    end if;
    return new;
  end if;

  if tg_table_name = 'catalog_import_products' then
    select lower(regexp_replace(trim(coalesce(s.store_name, '')), '\s+', ' ', 'g'))
      into v_brand_key
    from public.catalog_import_stores s where s.id = new.import_store_id;

    if exists (
      select 1 from public.catalog_import_products p
      join public.catalog_import_stores s on s.id = p.import_store_id
      where p.id is distinct from new.id
        and lower(regexp_replace(trim(coalesce(s.store_name, '')), '\s+', ' ', 'g')) = v_brand_key
        and lower(regexp_replace(trim(coalesce(p.product_name, '')), '\s+', ' ', 'g'))
            = lower(regexp_replace(trim(coalesce(new.product_name, '')), '\s+', ' ', 'g'))
    ) then
      raise exception using errcode = '23505', message = 'DUPLICATE_CATALOG_PRODUCT';
    end if;
    return new;
  end if;

  if tg_table_name = 'catalog_import_branches' then
    select lower(regexp_replace(trim(coalesce(s.store_name, '')), '\s+', ' ', 'g'))
      into v_brand_key
    from public.catalog_import_stores s where s.id = new.import_store_id;

    if exists (
      select 1 from public.catalog_import_branches b
      join public.catalog_import_stores s on s.id = b.import_store_id
      where b.id is distinct from new.id
        and lower(regexp_replace(trim(coalesce(s.store_name, '')), '\s+', ' ', 'g')) = v_brand_key
        and lower(regexp_replace(trim(coalesce(b.branch_name, '')), '\s+', ' ', 'g'))
            = lower(regexp_replace(trim(coalesce(new.branch_name, '')), '\s+', ' ', 'g'))
        and lower(regexp_replace(trim(coalesce(b.address, '')), '\s+', ' ', 'g'))
            = lower(regexp_replace(trim(coalesce(new.address, '')), '\s+', ' ', 'g'))
    ) then
      raise exception using errcode = '23505', message = 'DUPLICATE_CATALOG_BRANCH';
    end if;
    return new;
  end if;

  if tg_table_name = 'catalog_import_option_drafts' then
    select
      lower(regexp_replace(trim(coalesce(s.store_name, '')), '\s+', ' ', 'g')),
      lower(regexp_replace(trim(coalesce(p.product_name, '')), '\s+', ' ', 'g'))
    into v_brand_key, v_product_key
    from public.catalog_import_products p
    join public.catalog_import_stores s on s.id = p.import_store_id
    where p.id = new.import_product_id;

    if exists (
      select 1 from public.catalog_import_option_drafts o
      join public.catalog_import_products p on p.id = o.import_product_id
      join public.catalog_import_stores s on s.id = p.import_store_id
      where o.id is distinct from new.id
        and lower(regexp_replace(trim(coalesce(s.store_name, '')), '\s+', ' ', 'g')) = v_brand_key
        and lower(regexp_replace(trim(coalesce(p.product_name, '')), '\s+', ' ', 'g')) = v_product_key
        and lower(regexp_replace(trim(coalesce(o.group_key, '')), '\s+', ' ', 'g'))
            = lower(regexp_replace(trim(coalesce(new.group_key, '')), '\s+', ' ', 'g'))
        and lower(regexp_replace(trim(coalesce(o.option_name, '')), '\s+', ' ', 'g'))
            = lower(regexp_replace(trim(coalesce(new.option_name, '')), '\s+', ' ', 'g'))
    ) then
      raise exception using errcode = '23505', message = 'DUPLICATE_CATALOG_OPTION';
    end if;
    return new;
  end if;

  return new;
end;
$$;

revoke all on function private.prevent_catalog_import_duplicates() from public, anon, authenticated;

create trigger jib_catalog_import_brand_dedupe
before insert or update of store_name on public.catalog_import_stores
for each row execute function private.prevent_catalog_import_duplicates();

create trigger jib_catalog_import_product_dedupe
before insert or update of import_store_id, product_name on public.catalog_import_products
for each row execute function private.prevent_catalog_import_duplicates();

create trigger jib_catalog_import_branch_dedupe
before insert or update of import_store_id, branch_name, address on public.catalog_import_branches
for each row execute function private.prevent_catalog_import_duplicates();

create trigger jib_catalog_import_option_dedupe
before insert or update of import_product_id, group_key, option_name on public.catalog_import_option_drafts
for each row execute function private.prevent_catalog_import_duplicates();

create unique index if not exists jib_stores_normalized_name_uidx
  on public.stores (lower(regexp_replace(trim(name), '\s+', ' ', 'g')));

create unique index if not exists jib_products_store_normalized_name_uidx
  on public.products (store_id, lower(regexp_replace(trim(name), '\s+', ' ', 'g')));

create unique index if not exists jib_store_branches_normalized_identity_uidx
  on public.store_branches (
    store_id,
    lower(regexp_replace(trim(name), '\s+', ' ', 'g')),
    lower(regexp_replace(trim(coalesce(address, '')), '\s+', ' ', 'g'))
  );

create unique index if not exists jib_product_option_groups_normalized_title_uidx
  on public.product_option_groups (
    product_id,
    lower(regexp_replace(trim(title), '\s+', ' ', 'g'))
  );

create unique index if not exists jib_product_options_normalized_name_uidx
  on public.product_options (
    group_id,
    lower(regexp_replace(trim(name), '\s+', ' ', 'g'))
  );
