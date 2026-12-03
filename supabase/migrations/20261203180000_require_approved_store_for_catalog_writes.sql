-- Require store approval before merchants can add or edit branches/products.
-- Admin review remains available through the guarded admin RPCs.
drop policy if exists branches_insert_member on public.store_branches;
create policy branches_insert_member on public.store_branches
for insert to authenticated
with check (
  (select private.is_store_member(store_id))
  and status = 'pending'
  and exists (
    select 1 from public.stores s
    where s.id = store_id and s.status = 'approved'
  )
);

drop policy if exists branches_update_member_or_admin on public.store_branches;
create policy branches_update_member_or_admin on public.store_branches
for update to authenticated
using (
  (select private.is_admin())
  or (
    (select private.is_store_member(store_id))
    and exists (
      select 1 from public.stores s
      where s.id = store_id and s.status = 'approved'
    )
  )
)
with check (
  (select private.is_admin())
  or (
    (select private.is_store_member(store_id))
    and exists (
      select 1 from public.stores s
      where s.id = store_id and s.status = 'approved'
    )
  )
);

drop policy if exists products_insert_member_pending on public.products;
create policy products_insert_member_pending on public.products
for insert to authenticated
with check (
  (select private.is_store_member(store_id))
  and status = 'pending'
  and exists (
    select 1 from public.stores s
    where s.id = store_id and s.status = 'approved'
  )
);

drop policy if exists products_update_member_or_admin on public.products;
create policy products_update_member_or_admin on public.products
for update to authenticated
using (
  (select private.is_admin())
  or (
    (select private.is_store_member(store_id))
    and exists (
      select 1 from public.stores s
      where s.id = store_id and s.status = 'approved'
    )
  )
)
with check (
  (select private.is_admin())
  or (
    (select private.is_store_member(store_id))
    and exists (
      select 1 from public.stores s
      where s.id = store_id and s.status = 'approved'
    )
  )
);
