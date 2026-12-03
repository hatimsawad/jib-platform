revoke all on function public.rls_auto_enable() from public,anon,authenticated;
create index if not exists orders_branch_id_idx on public.orders(branch_id);
create index if not exists orders_branch_store_idx on public.orders(branch_id,store_id);
create index if not exists stores_owner_id_idx on public.stores(owner_id);
create index if not exists order_items_order_id_idx on public.order_items(order_id);
create index if not exists order_items_product_id_idx on public.order_items(product_id);
create index if not exists courier_wallet_order_id_idx on public.courier_wallet_ledger(order_id);
create index if not exists courier_settlements_created_by_idx on public.courier_settlements(created_by);
create index if not exists courier_settlements_paid_by_idx on public.courier_settlements(paid_by);
