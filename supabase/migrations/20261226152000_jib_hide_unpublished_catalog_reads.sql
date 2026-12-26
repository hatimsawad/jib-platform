-- Do not expose imported/unpublished catalogue rows or products without a published branch.
-- Public reads of the customer catalogue must follow the explicit branch visibility gate.

drop policy if exists catalog_import_products_anon_read on public.catalog_import_products;
drop policy if exists catalog_import_stores_anon_read on public.catalog_import_stores;
revoke all on table public.catalog_import_products from public,anon;
revoke all on table public.catalog_import_stores from public,anon;

drop policy if exists products_read_anon_approved on public.products;
create policy products_read_anon_approved
on public.products for select to anon
using (
  status='approved'
  and is_available is true
  and exists (
    select 1
    from public.stores s
    join public.store_branches b on b.store_id=s.id
    where s.id=products.store_id
      and s.status='approved'
      and b.status='approved'
      and b.customer_visible is true
  )
);

drop policy if exists products_read_authenticated_members on public.products;
create policy products_read_authenticated_members
on public.products for select to authenticated
using (
  (
    status='approved'
    and is_available is true
    and exists (
      select 1
      from public.stores s
      join public.store_branches b on b.store_id=s.id
      where s.id=products.store_id
        and s.status='approved'
        and b.status='approved'
        and b.customer_visible is true
    )
  )
  or (select private.is_store_member(products.store_id))
  or (select private.is_admin())
);

drop policy if exists stores_read_anon_approved on public.stores;
create policy stores_read_anon_approved
on public.stores for select to anon
using (
  status='approved'
  and exists (
    select 1 from public.store_branches b
    where b.store_id=stores.id
      and b.status='approved'
      and b.customer_visible is true
  )
);

drop policy if exists customer_directory_read_approved_stores_authenticated on public.stores;
drop policy if exists stores_read_authenticated_members on public.stores;
create policy stores_read_authenticated_members
on public.stores for select to authenticated
using (
  (
    status='approved'
    and exists (
      select 1 from public.store_branches b
      where b.store_id=stores.id
        and b.status='approved'
        and b.customer_visible is true
    )
  )
  or owner_id=(select auth.uid())
  or (select private.is_store_member(stores.id))
  or (select private.is_admin())
);

drop policy if exists price_snapshots_verified_read on public.price_snapshots;
create policy price_snapshots_verified_read
on public.price_snapshots for select to anon,authenticated
using (
  (
    verification_status='verified'
    and price_kind='exact'
    and exists (
      select 1
      from public.products p
      join public.stores s on s.id=p.store_id
      join public.store_branches b on b.id=price_snapshots.branch_id and b.store_id=s.id
      where p.id=price_snapshots.product_id
        and p.status='approved'
        and p.is_available is true
        and s.status='approved'
        and b.status='approved'
        and b.customer_visible is true
        and b.is_open is true
        and public.is_branch_open_now(b.id)
    )
  )
  or (select private.is_admin())
);

create or replace view public.customer_store_branches
with (security_invoker=true,security_barrier=true)
as
select
  b.id,
  b.store_id,
  b.name,
  b.city,
  b.status,
  b.is_open,
  b.hours_mode,
  b.timezone,
  b.opening_hours,
  b.availability_override
from public.store_branches b
join public.stores s on s.id=b.store_id
where b.status='approved'
  and b.customer_visible is true
  and b.is_open is true
  and s.status='approved';

-- These legacy staging-backed views are no longer part of the customer API.
-- Staging review is handled only through MFA-protected manager RPCs.
revoke all on table public.customer_catalog_directory from public,anon,authenticated;
revoke all on table public.customer_catalog_stores from public,anon,authenticated;
revoke all on table public.customer_catalog_products from public,anon,authenticated;
revoke all on table public.customer_store_products from public,anon,authenticated;
