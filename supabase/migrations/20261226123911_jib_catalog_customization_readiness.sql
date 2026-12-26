-- Track customization readiness for every imported catalog product.
alter table public.catalog_import_products
  add column if not exists customization_status text not null default 'needs_review'
  check(customization_status in ('needs_review','drafts_present','approved'));

update public.catalog_import_products p
set customization_status=case when exists(
  select 1 from public.catalog_import_option_drafts d where d.import_product_id=p.id
) then 'drafts_present' else 'needs_review' end
where p.customization_status='needs_review';

drop function if exists public.admin_list_catalog_import_staging(integer,integer,text,uuid);
create function public.admin_list_catalog_import_staging(
  p_limit integer default 200,p_offset integer default 0,p_search text default null,p_batch_id uuid default null
)
returns table(
  product_id uuid,import_store_id uuid,store_name text,store_approval_status text,
  product_name text,category text,observed_price_text text,jib_price_text text,
  jib_addon_mad numeric,price_kind text,approval_status text,price_source_status text,
  image_rights_status text,import_note text,customization_status text,
  option_draft_count integer,needs_price_count integer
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
         p.image_rights_status,p.import_note,p.customization_status,
         (select count(*)::integer from public.catalog_import_option_drafts d where d.import_product_id=p.id),
         (select count(*)::integer from public.catalog_import_option_drafts d where d.import_product_id=p.id and d.review_status='needs_price')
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
