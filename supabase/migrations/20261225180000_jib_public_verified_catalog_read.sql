-- Public catalog reads expose only approved products, active options, and verified branch prices.
revoke insert, update, delete, references on table public.product_option_groups from anon;
revoke insert, update, delete, references on table public.product_options from anon;
revoke select (created_by, verification_note) on table public.price_snapshots from anon;

drop policy if exists price_snapshots_verified_read on public.price_snapshots;
create policy price_snapshots_verified_read
on public.price_snapshots
for select
to anon, authenticated
using (
  (
    verification_status = 'verified'
    and price_kind = 'exact'
    and exists (
      select 1
      from public.products p
      join public.stores s on s.id = p.store_id
      join public.store_branches b on b.id = price_snapshots.branch_id and b.store_id = s.id
      where p.id = price_snapshots.product_id
        and p.status = 'approved'
        and p.is_available is true
        and s.status = 'approved'
        and b.status = 'approved'
        and b.is_open is true
        and public.is_branch_open_now(b.id)
    )
  )
  or (select private.is_admin())
);

drop policy if exists product_option_groups_read_anon_active on public.product_option_groups;
create policy product_option_groups_read_anon_active
on public.product_option_groups
for select
to anon
using (
  is_active is true
  and exists (
    select 1
    from public.products p
    join public.stores s on s.id = p.store_id
    where p.id = product_option_groups.product_id
      and p.status = 'approved'
      and p.is_available is true
      and s.status = 'approved'
  )
);

drop policy if exists product_option_groups_read_authenticated_admin on public.product_option_groups;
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
      join public.stores s on s.id = p.store_id
      where p.id = product_option_groups.product_id
        and p.status = 'approved'
        and p.is_available is true
        and s.status = 'approved'
    )
  )
);

drop policy if exists product_options_read_anon_active on public.product_options;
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
    join public.stores s on s.id = p.store_id
    where g.id = product_options.group_id
      and g.is_active is true
      and p.status = 'approved'
      and p.is_available is true
      and s.status = 'approved'
  )
);

drop policy if exists product_options_read_authenticated_admin on public.product_options;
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
      join public.stores s on s.id = p.store_id
      where g.id = product_options.group_id
        and g.is_active is true
        and p.status = 'approved'
        and p.is_available is true
        and s.status = 'approved'
    )
  )
);
