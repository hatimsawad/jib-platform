create or replace function public.admin_set_branch_customer_visibility(
  p_branch_id uuid,
  p_visible boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $visibility$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_visible then
    perform public.admin_publish_branch_to_customers(p_branch_id);
  else
    update public.store_branches
    set customer_visible=false
    where id=p_branch_id;
    if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
  end if;

  return p_visible;
end;
$visibility$;

revoke all on function public.admin_set_branch_customer_visibility(uuid,boolean) from public,anon;
grant execute on function public.admin_set_branch_customer_visibility(uuid,boolean) to authenticated;
