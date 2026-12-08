create or replace function public.admin_update_catalog_order_status(p_order_id uuid,p_status text,p_note text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not (select private.is_admin()) then raise exception 'ADMIN_REQUIRED'; end if;
  if p_status not in ('placed','confirmed','preparing','ready_for_pickup','out_for_delivery','delivered','cancelled') then
    raise exception 'INVALID_CATALOG_ORDER_STATUS';
  end if;
  update public.catalog_orders
  set status=p_status,
      manager_note=case when nullif(trim(coalesce(p_note,'')),'') is null then manager_note else left(trim(p_note),1000) end,
      managed_by=(select auth.uid()),updated_at=now()
  where id=p_order_id and status not in ('delivered','cancelled');
  if not found then raise exception 'CATALOG_ORDER_NOT_AVAILABLE'; end if;
end;
$function$;
revoke all on function public.admin_update_catalog_order_status(uuid,text,text) from public,anon;
grant execute on function public.admin_update_catalog_order_status(uuid,text,text) to authenticated;