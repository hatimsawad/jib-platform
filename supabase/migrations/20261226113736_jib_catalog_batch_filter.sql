drop function if exists public.admin_list_catalog_import_staging(integer,integer,text);
-- Manager-only paged review and bulk status updates for imported catalogue rows.
create or replace function public.admin_list_catalog_import_staging(
  p_limit integer default 200,
  p_offset integer default 0,
  p_search text default null,
  p_batch_id uuid default null
)
returns table(
  product_id uuid,
  import_store_id uuid,
  store_name text,
  store_approval_status text,
  product_name text,
  category text,
  observed_price_text text,
  jib_price_text text,
  jib_addon_mad numeric,
  price_kind text,
  approval_status text,
  price_source_status text,
  image_rights_status text,
  import_note text
)
language plpgsql
stable
security definer
set search_path = ''
as $list$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  return query
  select p.id,s.id,s.store_name,s.approval_status,p.product_name,p.category,
         coalesce(p.observed_price_text,p.observed_price_mad::text),
         coalesce(p.jib_price_text,p.jib_price_mad::text),
         p.jib_addon_mad,p.price_kind,p.approval_status,p.price_source_status,
         p.image_rights_status,p.import_note
  from public.catalog_import_products p
  join public.catalog_import_stores s on s.id=p.import_store_id
  where (p_batch_id is null or s.batch_id=p_batch_id)
    and (p_search is null or p_search='' or
      (s.store_name||' '||p.product_name||' '||coalesce(p.category,'')) ilike '%'||p_search||'%')
  order by s.store_name,p.product_name
  limit greatest(1,least(coalesce(p_limit,200),500))
  offset greatest(0,coalesce(p_offset,0));
end;
$list$;

revoke all on function public.admin_list_catalog_import_staging(integer,integer,text,uuid) from public,anon;
grant execute on function public.admin_list_catalog_import_staging(integer,integer,text,uuid) to authenticated;

create or replace function public.admin_review_catalog_import_products(
  p_product_ids uuid[],
  p_approval_status text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $review$
declare
  v_count integer;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_product_ids is null or cardinality(p_product_ids)=0 then
    raise exception 'PRODUCT_IDS_REQUIRED';
  end if;
  if p_approval_status not in ('pending','approved_for_import','rejected') then
    raise exception 'INVALID_APPROVAL_STATUS';
  end if;

  -- Approving a staging row never publishes it by itself. Public visibility
  -- still requires the related imported store to be approved too, and branch
  -- data/price/image rights are separately checked before operational import.
  update public.catalog_import_products
  set approval_status=p_approval_status
  where id=any(p_product_ids)
    and approval_status is distinct from p_approval_status;

  get diagnostics v_count=row_count;
  return v_count;
end;
$review$;

revoke all on function public.admin_review_catalog_import_products(uuid[],text) from public,anon;
grant execute on function public.admin_review_catalog_import_products(uuid[],text) to authenticated;

create or replace function public.admin_review_catalog_import_stores(
  p_store_ids uuid[],
  p_approval_status text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $store_review$
declare
  v_count integer;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_store_ids is null or cardinality(p_store_ids)=0 then
    raise exception 'STORE_IDS_REQUIRED';
  end if;
  if p_approval_status not in ('pending','approved_for_import','rejected') then
    raise exception 'INVALID_APPROVAL_STATUS';
  end if;

  if p_approval_status='approved_for_import' and exists(
    select 1 from public.catalog_import_stores s
    where s.id=any(p_store_ids)
      and (
        s.city is null or trim(s.city)=''
        or s.coverage_status not in ('verified','covered')
        or s.evidence is null or trim(s.evidence)=''
      )
  ) then
    raise exception 'STORE_BRANCH_EVIDENCE_REQUIRED';
  end if;

  update public.catalog_import_stores
  set approval_status=p_approval_status
  where id=any(p_store_ids)
    and approval_status is distinct from p_approval_status;

  get diagnostics v_count=row_count;
  return v_count;
end;
$store_review$;

revoke all on function public.admin_review_catalog_import_stores(uuid[],text) from public,anon;
grant execute on function public.admin_review_catalog_import_stores(uuid[],text) to authenticated;
