-- JIB least-privilege Data API grants.
-- Replaces broad default grants with explicit column-level access.
revoke all privileges on all tables in schema public from public,anon,authenticated;
revoke all privileges on all sequences in schema public from public,anon,authenticated;

grant usage on schema public to anon,authenticated;

-- Public catalogue: only approved/visible fields are exposed; coordinates and ownership stay private.
grant select (id,name,category,description,phone,city,logo_url,status,created_at,updated_at)
  on public.stores to anon,authenticated;
grant select (id,store_id,name,address,city,status,is_open,created_at,updated_at)
  on public.store_branches to anon,authenticated;
grant select (id,store_id,name,description,category,price_mad,image_url,status,is_available,created_at,updated_at)
  on public.products to anon,authenticated;
grant select (singleton,delivery_fee_enabled,customer_delivery_fee_mad,updated_at)
  on public.delivery_settings to anon,authenticated;

-- Signed-in self/admin/merchant/courier reads are further scoped by RLS.
grant select (id,full_name,phone,avatar_url,created_at,updated_at)
  on public.profiles to authenticated;
grant update (full_name,phone,avatar_url)
  on public.profiles to authenticated;
grant select (user_id) on public.admin_users to authenticated;
grant select (store_id,user_id,member_role,created_at)
  on public.store_members to authenticated;
grant select (user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,kyc_reviewed_at,city,vehicle_type,is_approved,is_online,last_seen_at,created_at,updated_at)
  on public.courier_profiles to authenticated;
grant select (
  id,customer_id,customer_phone,store_id,branch_id,courier_id,status,payment_method,payment_status,
  delivery_address,estimated_distance_km,subtotal_mad,delivery_fee_mad,total_mad,courier_fee_mad,
  merchant_accepted_at,courier_assigned_at,picked_up_at,delivered_at,cancelled_at,created_at,updated_at
) on public.orders to authenticated;
grant select (id,order_id,product_id,product_name_snapshot,unit_price_mad,quantity,line_total_mad,created_at)
  on public.order_items to authenticated;
grant select (id,courier_id,order_id,entry_type,amount_mad,note,created_at)
  on public.courier_wallet_ledger to authenticated;
grant select (id,courier_id,period_start,period_end,delivery_earnings_mad,status,note,created_by,created_at,paid_by,paid_at)
  on public.courier_settlements to authenticated;

-- Merchant writes are column-limited and row-scoped by RLS.
grant insert (store_id,name,description,category,price_mad,image_url)
  on public.products to authenticated;
grant update (name,description,category,price_mad,image_url,is_available)
  on public.products to authenticated;
grant insert (store_id,name,address,city,latitude,longitude)
  on public.store_branches to authenticated;
grant update (name,address,city,latitude,longitude,is_open)
  on public.store_branches to authenticated;
grant update (customer_delivery_fee_mad,delivery_fee_enabled)
  on public.delivery_settings to authenticated;

-- No client can write orders, wallet rows, courier profiles, GPS history, admin roles, or store membership.
revoke insert,update,delete,truncate,references,trigger on public.orders,public.order_items,
  public.admin_users,public.store_members,public.courier_wallet_ledger,public.courier_profiles,
  public.courier_location_events,public.courier_settlements from anon,authenticated;
revoke insert,update,delete,truncate,references,trigger on public.stores from anon,authenticated;
revoke insert,update,delete,truncate,references,trigger on public.profiles from anon,authenticated;
revoke insert,update,delete,truncate,references,trigger on public.products,public.store_branches,public.delivery_settings from anon,authenticated;
grant insert (store_id,name,description,category,price_mad,image_url) on public.products to authenticated;
grant update (name,description,category,price_mad,image_url,is_available) on public.products to authenticated;
grant insert (store_id,name,address,city,latitude,longitude) on public.store_branches to authenticated;
grant update (name,address,city,latitude,longitude,is_open) on public.store_branches to authenticated;
grant update (customer_delivery_fee_mad,delivery_fee_enabled) on public.delivery_settings to authenticated;
grant update (full_name,phone,avatar_url) on public.profiles to authenticated;

-- The legacy event-trigger function is not a client-facing RPC.
DO $jib_local_compat$
BEGIN
  -- Hosted Supabase may provision this optional Automatic RLS event-trigger function.
  -- Clean local Supabase runtimes do not create it; keep the migration portable.
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;
END;
$jib_local_compat$;

-- Cover foreign keys used in joins and deletion checks.
create index if not exists orders_branch_id_idx on public.orders(branch_id);
create index if not exists orders_branch_store_idx on public.orders(branch_id,store_id);
create index if not exists stores_owner_id_idx on public.stores(owner_id);
create index if not exists order_items_order_id_idx on public.order_items(order_id);
create index if not exists order_items_product_id_idx on public.order_items(product_id);
create index if not exists courier_wallet_order_id_idx on public.courier_wallet_ledger(order_id);
create index if not exists courier_settlements_created_by_idx on public.courier_settlements(created_by);
create index if not exists courier_settlements_paid_by_idx on public.courier_settlements(paid_by);
