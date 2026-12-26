create or replace function public.admin_list_pending_catalog_images(p_limit integer default 100)
returns table(
  product_id uuid,
  store_name text,
  product_name text,
  image_pending_path text,
  image_pending_uploaded_at timestamptz,
  image_pending_uploaded_by uuid,
  image_permission_note text
)
language plpgsql
stable
security definer
set search_path = ''
as $list$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  return query
  select p.id,s.store_name,p.product_name,p.image_pending_path,
         p.image_pending_uploaded_at,p.image_pending_uploaded_by,p.image_permission_note
  from public.catalog_import_products p
  join public.catalog_import_stores s on s.id=p.import_store_id
  where p.image_pending_path is not null
  order by p.image_pending_uploaded_at desc nulls last
  limit greatest(1,least(coalesce(p_limit,100),500));
end;
$list$;
revoke all on function public.admin_list_pending_catalog_images(integer) from public,anon;
grant execute on function public.admin_list_pending_catalog_images(integer) to authenticated;
