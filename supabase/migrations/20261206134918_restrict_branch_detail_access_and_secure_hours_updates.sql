create or replace view public.customer_store_branches
with (security_barrier = true, security_invoker = false)
as
select b.id, b.store_id, b.name, b.city, b.status, b.is_open,
       b.hours_mode, b.timezone, b.opening_hours, b.availability_override
from public.store_branches b
join public.stores s on s.id=b.store_id
where b.status='approved' and b.is_open is true and s.status='approved';

grant select on public.customer_store_branches to anon, authenticated;

drop policy if exists branches_read_approved_or_member on public.store_branches;
create policy branches_read_admin_member_assigned_courier
on public.store_branches for select to authenticated
using (
  (select private.is_admin())
  or (select private.is_store_member(store_id))
  or exists (
    select 1 from public.orders o
    where o.branch_id=store_branches.id
      and o.courier_id=(select auth.uid())
  )
);

revoke select on table public.store_branches from anon;
revoke select (address, city, created_at, id, is_open, name, status, store_id, updated_at)
  on table public.store_branches from anon;

grant select (hours_mode, timezone, opening_hours, availability_override)
  on table public.store_branches to authenticated;

create or replace function public.admin_update_branch_hours(
  p_branch_id uuid,
  p_is_open boolean,
  p_hours_mode text,
  p_opening_hours jsonb,
  p_availability_override text
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not private.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode='42501';
  end if;
  if p_is_open is null
     or p_hours_mode is null
     or p_hours_mode not in ('automatic','always_open')
     or p_availability_override is null
     or p_availability_override not in ('schedule','open','closed')
     or p_opening_hours is null
     or jsonb_typeof(p_opening_hours) <> 'object' then
    raise exception 'INVALID_BRANCH_HOURS_SETTINGS';
  end if;
  if not (p_opening_hours ?& array['mon','tue','wed','thu','fri','sat','sun']) then
    raise exception 'INVALID_OPENING_HOURS_DAYS';
  end if;
  update public.store_branches
     set is_open=p_is_open,
         hours_mode=p_hours_mode,
         timezone='Africa/Casablanca',
         opening_hours=p_opening_hours,
         availability_override=p_availability_override,
         updated_at=now()
   where id=p_branch_id;
  if not found then
    raise exception 'BRANCH_NOT_FOUND';
  end if;
end;
$function$;

revoke all on function public.admin_update_branch_hours(uuid,boolean,text,jsonb,text) from public, anon;
grant execute on function public.admin_update_branch_hours(uuid,boolean,text,jsonb,text) to authenticated;
