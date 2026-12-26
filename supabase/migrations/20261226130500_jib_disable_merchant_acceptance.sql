-- JIB test environment uses courier purchase only; merchant accept/reject is disabled.
alter table public.orders
  alter column fulfillment_mode_snapshot set default 'courier_purchase',
  alter column fulfillment_mode_snapshot set not null;
alter table public.orders
  drop constraint if exists orders_jib_courier_purchase_only_check;
alter table public.orders
  add constraint orders_jib_courier_purchase_only_check
  check (fulfillment_mode_snapshot='courier_purchase');

revoke all on function public.merchant_accept_order(uuid) from public,anon,authenticated;
