create or replace view public.customer_store_branches
with (security_barrier = true, security_invoker = true)
as
select b.id, b.store_id, b.name, b.city, b.status, b.is_open,
       b.hours_mode, b.timezone, b.opening_hours, b.availability_override
from public.store_branches b
join public.stores s on s.id=b.store_id
where b.status='approved' and b.is_open is true and s.status='approved';

revoke all on public.customer_store_branches from public, authenticated;
grant select on public.customer_store_branches to anon;

revoke select on table public.store_branches from anon;
revoke select (address, city, created_at, id, is_open, name, status, store_id, updated_at)
  on table public.store_branches from anon;
grant select (id, store_id, name, city, status, is_open, hours_mode, timezone, opening_hours, availability_override)
  on table public.store_branches to anon;

drop policy if exists branches_read_admin_member_assigned_courier on public.store_branches;
drop policy if exists branches_read_public_anon on public.store_branches;

create policy branches_read_public_anon
on public.store_branches for select to anon
using (
  status='approved'
  and is_open is true
  and exists (
    select 1 from public.stores s
    where s.id=store_branches.store_id and s.status='approved'
  )
);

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

grant select (hours_mode, timezone, opening_hours, availability_override)
  on table public.store_branches to authenticated;
