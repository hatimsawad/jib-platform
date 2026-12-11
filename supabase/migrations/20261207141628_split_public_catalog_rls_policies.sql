-- Keep public browse access independent from private manager/member helpers.
-- The helpers remain authenticated-only; anonymous policies expose approved,
-- available catalog rows only and cannot call private.is_admin/is_store_member.

drop policy if exists stores_read_public_or_owner on public.stores;
create policy stores_read_anon_approved
on public.stores
for select
to anon
using (status = 'approved');

create policy stores_read_authenticated_members
on public.stores
for select
to authenticated
using (
  status = 'approved'
  or owner_id = (select auth.uid())
  or (select private.is_store_member(stores.id))
  or (select private.is_admin())
);

drop policy if exists products_read_approved_or_member on public.products;
create policy products_read_anon_approved
on public.products
for select
to anon
using (
  status = 'approved'
  and is_available is true
  and exists (
    select 1
    from public.stores s
    where s.id = products.store_id
      and s.status = 'approved'
  )
);

create policy products_read_authenticated_members
on public.products
for select
to authenticated
using (
  (
    status = 'approved'
    and is_available is true
    and exists (
      select 1
      from public.stores s
      where s.id = products.store_id
        and s.status = 'approved'
    )
  )
  or (select private.is_store_member(products.store_id))
  or (select private.is_admin())
);

drop policy if exists "Read active product option groups or admin catalog" on public.product_option_groups;
create policy product_option_groups_read_anon_active
on public.product_option_groups
for select
to anon
using (
  is_active is true
  and exists (
    select 1
    from public.products p
    where p.id = product_option_groups.product_id
      and p.status = 'approved'
      and p.is_available is true
  )
);

create policy product_option_groups_read_authenticated_admin
on public.product_option_groups
for select
to authenticated
using (
  (select private.is_admin())
  or (
    is_active is true
    and exists (
      select 1
      from public.products p
      where p.id = product_option_groups.product_id
        and p.status = 'approved'
        and p.is_available is true
    )
  )
);

drop policy if exists "Read active product options or admin catalog" on public.product_options;
create policy product_options_read_anon_active
on public.product_options
for select
to anon
using (
  is_active is true
  and exists (
    select 1
    from public.product_option_groups g
    join public.products p on p.id = g.product_id
    where g.id = product_options.group_id
      and g.is_active is true
      and p.status = 'approved'
      and p.is_available is true
  )
);

create policy product_options_read_authenticated_admin
on public.product_options
for select
to authenticated
using (
  (select private.is_admin())
  or (
    is_active is true
    and exists (
      select 1
      from public.product_option_groups g
      join public.products p on p.id = g.product_id
      where g.id = product_options.group_id
        and g.is_active is true
        and p.status = 'approved'
        and p.is_available is true
    )
  )
);
