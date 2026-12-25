-- JIB v2.0 schema proposal.
-- REVIEW ONLY: do not run against production until a reviewed migration plan and
-- explicit production-DB approval have been obtained.
begin;

create table if not exists public.price_snapshots (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  branch_id uuid references public.store_branches(id) on delete set null,
  region text not null default 'Rabat',
  reference_price_mad numeric(10,2) not null check (reference_price_mad > 0),
  range_low_mad numeric(10,2),
  range_high_mad numeric(10,2),
  jib_addon_mad numeric(10,2) not null check (jib_addon_mad in (0,0.50,1,2,5)),
  price_kind text not null default 'exact'
    check (price_kind in ('exact','upper_safe','estimated')),
  source text not null check (length(trim(source)) between 2 and 500),
  observed_at timestamptz not null,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','cross_checked','verified','stale','rejected')),
  verification_note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint price_snapshot_range_valid check (
    (range_low_mad is null and range_high_mad is null)
    or (range_low_mad > 0 and range_high_mad >= range_low_mad)
  )
);

create index if not exists price_snapshots_product_observed_idx
  on public.price_snapshots(product_id, observed_at desc);
create index if not exists price_snapshots_branch_observed_idx
  on public.price_snapshots(branch_id, observed_at desc);

alter table public.order_items
  add column if not exists price_snapshot_id uuid references public.price_snapshots(id) on delete restrict,
  add column if not exists reference_unit_price_mad numeric(10,2) check (reference_unit_price_mad > 0),
  add column if not exists jib_addon_mad numeric(10,2) check (jib_addon_mad in (0,0.50,1,2,5)),
  add column if not exists cashier_unit_price_mad numeric(10,2) check (cashier_unit_price_mad > 0);

alter table public.orders
  add column if not exists cashier_total_mad numeric(10,2) check (cashier_total_mad >= 0),
  add column if not exists cashier_paid_at timestamptz,
  add column if not exists customer_decision_required boolean not null default false;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (
  status in (
    'placed','shopping','paid_at_cashier','en_route','delivered',
    'awaiting_customer_decision','cancelled','refunded',
    -- Temporary compatibility values for already-created v1/v2 records.
    'accepted','assigned','picked_up'
  )
);

create table if not exists public.order_adjustments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  reason text not null check (reason in (
    'cashier_lower_gt_1','cashier_lower_le_1',
    'cashier_higher_within_limits','cashier_higher_over_limit',
    'substitution','item_cancelled'
  )),
  jib_unit_price_mad numeric(10,2) not null check (jib_unit_price_mad > 0),
  cashier_unit_price_mad numeric(10,2) not null check (cashier_unit_price_mad > 0),
  difference_per_unit_mad numeric(10,2) not null,
  quantity integer not null check (quantity between 1 and 50),
  line_difference_mad numeric(10,2) not null,
  customer_decision text not null default 'not_required'
    check (customer_decision in (
      'not_required','pending','accept_difference','substitute',
      'cancel_item','refund_or_credit','keep_minor_difference','jib_absorbs'
    )),
  customer_decision_note text,
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists order_adjustments_order_idx on public.order_adjustments(order_id, created_at);
create index if not exists order_adjustments_decision_idx on public.order_adjustments(customer_decision, created_at);

create table if not exists public.order_purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id),
  storage_path text not null unique,
  cashier_total_mad numeric(10,2) not null check (cashier_total_mad >= 0),
  purchased_at timestamptz not null,
  receipt_note text,
  created_at timestamptz not null default now()
);

create index if not exists order_purchase_receipts_order_idx
  on public.order_purchase_receipts(order_id, purchased_at desc);

create or replace function private.is_order_party(p_order_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.orders o
    where o.id = p_order_id
      and (
        o.customer_id = (select auth.uid())
        or o.courier_id = (select auth.uid())
        or (select private.is_admin())
      )
  );
$$;

create or replace function private.can_upload_order_receipt(p_object_name text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare v_order_id uuid;
begin
  v_order_id := split_part(p_object_name, '/', 1)::uuid;
  return exists (
    select 1 from public.orders o
    where o.id = v_order_id
      and (o.courier_id = (select auth.uid()) or (select private.is_admin()))
      and o.status in ('shopping','paid_at_cashier')
  );
exception when others then
  return false;
end;
$$;

create or replace function private.can_read_order_receipt(p_object_name text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare v_order_id uuid;
begin
  v_order_id := split_part(p_object_name, '/', 1)::uuid;
  return private.is_order_party(v_order_id);
exception when others then
  return false;
end;
$$;

revoke all on function private.is_order_party(uuid) from public;
revoke all on function private.can_upload_order_receipt(text) from public;
revoke all on function private.can_read_order_receipt(text) from public;
grant execute on function private.is_order_party(uuid) to authenticated;
grant execute on function private.can_upload_order_receipt(text) to authenticated;
grant execute on function private.can_read_order_receipt(text) to authenticated;

alter table public.price_snapshots enable row level security;
alter table public.order_adjustments enable row level security;
alter table public.order_purchase_receipts enable row level security;

drop policy if exists price_snapshots_verified_read on public.price_snapshots;
create policy price_snapshots_verified_read on public.price_snapshots
for select to anon, authenticated
using (
  (
    verification_status in ('cross_checked','verified')
    and exists (
      select 1 from public.products p
      join public.stores s on s.id = p.store_id
      where p.id = product_id and p.status = 'approved' and s.status = 'approved'
    )
  )
  or (select private.is_admin())
);

drop policy if exists price_snapshots_admin_manage on public.price_snapshots;
create policy price_snapshots_admin_manage on public.price_snapshots
for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

drop policy if exists order_adjustments_order_party_read on public.order_adjustments;
create policy order_adjustments_order_party_read on public.order_adjustments
for select to authenticated using ((select private.is_order_party(order_id)));

drop policy if exists order_adjustments_courier_insert on public.order_adjustments;
create policy order_adjustments_courier_insert on public.order_adjustments
for insert to authenticated
with check (
  (
    exists (
      select 1 from public.orders o
      where o.id = order_id and o.courier_id = (select auth.uid())
        and o.status in ('shopping','awaiting_customer_decision')
    )
  )
  or (select private.is_admin())
);

drop policy if exists order_adjustments_admin_update on public.order_adjustments;
create policy order_adjustments_admin_update on public.order_adjustments
for update to authenticated using ((select private.is_admin()))
with check ((select private.is_admin()));

drop policy if exists order_receipts_order_party_read on public.order_purchase_receipts;
create policy order_receipts_order_party_read on public.order_purchase_receipts
for select to authenticated using ((select private.is_order_party(order_id)));

drop policy if exists order_receipts_assigned_courier_insert on public.order_purchase_receipts;
create policy order_receipts_assigned_courier_insert on public.order_purchase_receipts
for insert to authenticated
with check (
  (
    uploaded_by = (select auth.uid())
    and exists (
      select 1 from public.orders o
      where o.id = order_id and o.courier_id = (select auth.uid())
        and o.status in ('shopping','paid_at_cashier')
    )
  )
  or (select private.is_admin())
);

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values (
  'jib-order-purchase-receipts',
  'jib-order-purchase-receipts',
  false,
  10485760,
  array['image/jpeg','image/png','application/pdf']
)
on conflict (id) do nothing;

drop policy if exists jib_order_receipts_read_private on storage.objects;
create policy jib_order_receipts_read_private on storage.objects
for select to authenticated
using (
  bucket_id = 'jib-order-purchase-receipts'
  and (select private.can_read_order_receipt(name))
);

drop policy if exists jib_order_receipts_upload_assigned on storage.objects;
create policy jib_order_receipts_upload_assigned on storage.objects
for insert to authenticated
with check (
  bucket_id = 'jib-order-purchase-receipts'
  and (select private.can_upload_order_receipt(name))
);

drop policy if exists jib_order_receipts_delete_admin on storage.objects;
create policy jib_order_receipts_delete_admin on storage.objects
for delete to authenticated
using (
  bucket_id = 'jib-order-purchase-receipts'
  and (select private.is_admin())
);

revoke all on public.price_snapshots, public.order_adjustments, public.order_purchase_receipts from anon, authenticated;
grant select on public.price_snapshots to anon, authenticated;
-- Insert/update are restricted by price_snapshots_admin_manage RLS to JIB admins only.
grant insert, update on public.price_snapshots to authenticated;
grant select, insert, update on public.order_adjustments to authenticated;
grant select, insert on public.order_purchase_receipts to authenticated;

commit;
