-- Preserve the previous empty JIB V1 schema before installing the current JIB schema.
-- Existing rows were checked as zero before this move. Nothing is dropped.
create schema if not exists legacy_jib_v1;
revoke all on schema legacy_jib_v1 from public,anon,authenticated;
alter table public.profiles set schema legacy_jib_v1;
alter table public.stores set schema legacy_jib_v1;
alter table public.store_branches set schema legacy_jib_v1;
alter table public.products set schema legacy_jib_v1;
alter table public.courier_profiles set schema legacy_jib_v1;
alter table public.orders set schema legacy_jib_v1;
alter table public.order_items set schema legacy_jib_v1;
alter table public.courier_location_events set schema legacy_jib_v1;
alter table public.courier_wallet_ledger set schema legacy_jib_v1;
