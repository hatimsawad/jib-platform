-- JIB V2 database security and schema assertions.
-- Run the full script in Supabase SQL Editor after applying the JIB migrations.
-- The test transaction is rolled back; no production business rows are created.
begin;

do $jib$
declare
  v_table text;
  v_missing text[] := array[]::text[];
  v_rls_missing text[] := array[]::text[];
  v_function regprocedure;
begin
  foreach v_table in array array[
    'profiles','admin_users','stores','store_members','store_branches','products',
    'courier_profiles','delivery_settings','orders','order_items',
    'courier_location_events','courier_wallet_ledger','courier_settlements'
  ] loop
    if to_regclass(format('public.%I',v_table)) is null then
      v_missing := array_append(v_missing,v_table);
    elsif not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=v_table and c.relrowsecurity=true
    ) then
      v_rls_missing := array_append(v_rls_missing,v_table);
    end if;
  end loop;

  if cardinality(v_missing)>0 then
    raise exception 'Missing JIB V2 tables: %', array_to_string(v_missing,',');
  end if;
  if cardinality(v_rls_missing)>0 then
    raise exception 'RLS disabled on: %', array_to_string(v_rls_missing,',');
  end if;

  if to_regclass('private.jib_admin_audit_events') is null
     or not exists (select 1 from pg_class where oid='private.jib_admin_audit_events'::regclass and relrowsecurity) then
    raise exception 'Private JIB Manager audit table is missing or RLS is disabled';
  end if;
  if has_table_privilege('anon','private.jib_admin_audit_events','SELECT')
     or has_table_privilege('authenticated','private.jib_admin_audit_events','SELECT')
     or has_table_privilege('anon','private.jib_admin_audit_events','INSERT')
     or has_table_privilege('authenticated','private.jib_admin_audit_events','INSERT') then
    raise exception 'Clients must not read or write the private audit table directly';
  end if;

  v_function := to_regprocedure('public.admin_list_audit_events(integer)');
  if v_function is null
     or not has_function_privilege('authenticated',v_function,'EXECUTE')
     or has_function_privilege('anon',v_function,'EXECUTE')
     or (select prosecdef from pg_proc where oid=v_function) is distinct from true
     or position('private.is_admin()' in pg_get_functiondef(v_function)) = 0 then
    raise exception 'Audit reader must be a manager-guarded SECURITY DEFINER RPC';
  end if;

  if has_function_privilege('anon','public.set_updated_at()','EXECUTE')
     or has_function_privilege('authenticated','public.set_updated_at()','EXECUTE') then
    raise exception 'Clients must not directly execute the timestamp trigger function';
  end if;

  if has_table_privilege('authenticated','public.orders','INSERT')
     or has_table_privilege('authenticated','public.orders','UPDATE')
     or has_table_privilege('authenticated','public.orders','DELETE') then
    raise exception 'Authenticated clients must not directly mutate orders';
  end if;
  if has_table_privilege('authenticated','public.order_items','INSERT')
     or has_table_privilege('authenticated','public.order_items','UPDATE')
     or has_table_privilege('authenticated','public.order_items','DELETE') then
    raise exception 'Authenticated clients must not directly mutate order_items';
  end if;
  if has_table_privilege('authenticated','public.courier_profiles','INSERT')
     or has_table_privilege('authenticated','public.courier_profiles','UPDATE')
     or has_table_privilege('authenticated','public.courier_profiles','DELETE') then
    raise exception 'Courier profile changes must go through the guarded KYC RPC';
  end if;

  if has_column_privilege('authenticated','public.products','status','UPDATE')
     or has_column_privilege('authenticated','public.products','store_id','UPDATE') then
    raise exception 'Merchants must not directly approve products or move them between stores';
  end if;
  if has_column_privilege('authenticated','public.store_branches','status','UPDATE')
     or has_column_privilege('authenticated','public.store_branches','store_id','UPDATE') then
    raise exception 'Merchants must not directly approve branches or move them between stores';
  end if;
  if has_table_privilege('authenticated','public.store_members','INSERT')
     or has_table_privilege('authenticated','public.store_members','UPDATE')
     or has_table_privilege('authenticated','public.store_members','DELETE') then
    raise exception 'Store memberships must not be self-assigned by clients';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid='public.stores'::regclass
      and tgname='stores_add_owner'
      and not tgisinternal
  ) then
    raise exception 'New store requests must automatically create an owner membership';
  end if;
  if to_regclass('public.customer_store_branches') is null
     or not has_table_privilege('anon','public.customer_store_branches','SELECT') then
    raise exception 'Safe public customer branch view is missing or unreadable';
  end if;
  if has_table_privilege('anon','public.store_branches','SELECT')
     or has_column_privilege('anon','public.store_branches','address','SELECT')
     or has_column_privilege('anon','public.store_branches','latitude','SELECT')
     or has_column_privilege('anon','public.store_branches','longitude','SELECT') then
    raise exception 'Anonymous users must not read internal branch rows or address/coordinates';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='customer_store_branches'
      and column_name in ('address','latitude','longitude')
  ) then
    raise exception 'Customer branch view must omit branch address and coordinates';
  end if;
  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='customer_store_branches'
      and c.reloptions @> array['security_barrier=true','security_invoker=true']
  ) then
    raise exception 'Customer branch view must be SECURITY INVOKER and SECURITY BARRIER';
  end if;
  if has_table_privilege('authenticated','public.customer_store_branches','SELECT') then
    raise exception 'Authenticated customers must use the isolated anon client for public branch data';
  end if;
  if not has_column_privilege('anon','public.store_branches','name','SELECT')
     or not has_column_privilege('anon','public.store_branches','hours_mode','SELECT')
     or has_column_privilege('anon','public.store_branches','address','SELECT')
     or has_column_privilege('anon','public.store_branches','latitude','SELECT')
     or has_column_privilege('anon','public.store_branches','longitude','SELECT') then
    raise exception 'Anonymous branch grants must expose only safe public fields';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='store_branches'
      and policyname='branches_read_public_anon'
      and roles @> array['anon']::name[]
  ) then
    raise exception 'Public anonymous branch policy is missing';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='store_branches'
      and policyname='branches_read_admin_member_assigned_courier'
      and roles @> array['authenticated']::name[]
  ) then
    raise exception 'Direct branch reads must be restricted to admins, store members, and assigned couriers';
  end if;
  if has_column_privilege('authenticated','public.store_branches','hours_mode','UPDATE')
     or has_column_privilege('authenticated','public.store_branches','opening_hours','UPDATE')
     or has_column_privilege('authenticated','public.store_branches','availability_override','UPDATE') then
    raise exception 'Branch schedule changes must use the admin-only hours RPC';
  end if;
  v_function := to_regprocedure('public.admin_update_branch_hours(uuid,boolean,text,jsonb,text)');
  if v_function is null
     or not has_function_privilege('authenticated',v_function,'EXECUTE')
     or has_function_privilege('anon',v_function,'EXECUTE') then
    raise exception 'Admin-only branch hours RPC is missing or has unsafe grants';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='products'
      and policyname='products_insert_member_pending'
      and with_check like '%status = ''approved''%'
  ) then
    raise exception 'Merchants must not add products until their store is approved';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='store_branches'
      and policyname='branches_insert_member'
      and with_check like '%status = ''approved''%'
  ) then
    raise exception 'Merchants must not add branches until their store is approved';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='products'
      and policyname='products_update_member_or_admin'
      and qual like '%status = ''approved''%'
      and with_check like '%status = ''approved''%'
  ) then
    raise exception 'Merchant product edits must require an approved store';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='store_branches'
      and policyname='branches_update_member_or_admin'
      and qual like '%status = ''approved''%'
      and with_check like '%status = ''approved''%'
  ) then
    raise exception 'Merchant branch edits must require an approved store';
  end if;

  if not exists (
    select 1 from storage.buckets
    where id='jib-courier-kyc' and public=false and file_size_limit=5242880
      and allowed_mime_types @> array['image/jpeg','image/png','application/pdf']::text[]
  ) then
    raise exception 'Private KYC bucket or 5MB size limit missing';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='courier_kyc_storage_owner_or_admin_read'
  ) then
    raise exception 'Private KYC read policy missing';
  end if;
  if has_table_privilege('anon','public.courier_settlements','SELECT') then
    raise exception 'Anonymous users must not read courier settlements';
  end if;
  if not has_column_privilege('authenticated','public.courier_settlements','id','SELECT') then
    raise exception 'Authenticated role must have scoped settlement column reads; RLS will scope each courier';
  end if;
  if has_column_privilege('anon','public.courier_settlements','id','SELECT') then
    raise exception 'Anonymous users must not read settlement columns';
  end if;
  if has_column_privilege('authenticated','public.profiles','full_name','UPDATE') is false then
    raise exception 'Profile self-update grant missing';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='profiles' and column_name='role'
  ) then
    raise exception 'Profiles must not expose a client-editable role column';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='orders'
      and column_name='customer_phone' and is_nullable='NO'
  ) then
    raise exception 'Orders must retain a required customer contact number';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.courier_wallet_ledger'::regclass
      and conname like '%entry_type_check%'
      and pg_get_constraintdef(oid) like '%cod_remitted%'
  ) then
    raise exception 'Courier ledger must separately track COD remittance';
  end if;

  if not has_column_privilege('anon','public.stores','name','SELECT')
     or not has_column_privilege('anon','public.products','name','SELECT') then
    raise exception 'Public catalogue SELECT grants are missing';
  end if;
  if has_table_privilege('authenticated','public.courier_location_events','INSERT')
     or has_table_privilege('anon','public.courier_location_events','INSERT') then
    raise exception 'Clients must not insert GPS history directly; use trusted heartbeat RPCs';
  end if;
  if has_column_privilege('anon','public.stores','owner_id','SELECT')
     or has_column_privilege('authenticated','public.stores','owner_id','SELECT') then
    raise exception 'Store owner IDs must not be exposed through catalogue reads';
  end if;
  if has_column_privilege('anon','public.store_branches','latitude','SELECT')
     or has_column_privilege('authenticated','public.store_branches','latitude','SELECT')
     or has_column_privilege('anon','public.store_branches','longitude','SELECT')
     or has_column_privilege('authenticated','public.store_branches','longitude','SELECT') then
    raise exception 'Branch coordinates must not be exposed through catalogue reads';
  end if;
  if has_column_privilege('authenticated','public.orders','customer_latitude','SELECT')
     or has_column_privilege('authenticated','public.orders','customer_longitude','SELECT') then
    raise exception 'Customer GPS coordinates must not be exposed through order reads';
  end if;

  v_function := to_regprocedure('public.create_order_idempotent(uuid,uuid,text,double precision,double precision,numeric,jsonb)');
  if v_function is null or not has_function_privilege('authenticated',v_function,'EXECUTE') then
    raise exception 'Authenticated idempotent create_order RPC is missing';
  end if;
  if has_function_privilege('anon',v_function,'EXECUTE') then
    raise exception 'Anonymous users must not create orders';
  end if;
  if has_function_privilege('authenticated','public.create_order(uuid,text,double precision,double precision,numeric,jsonb)','EXECUTE') then
    raise exception 'Legacy non-idempotent order RPC must not remain callable';
  end if;
  if has_table_privilege('anon','private.order_request_keys','SELECT')
     or has_table_privilege('authenticated','private.order_request_keys','SELECT') then
    raise exception 'Order request keys must not be readable through client roles';
  end if;

  v_function := to_regprocedure('public.courier_resubmit_kyc(text,text,text,text)');
  if v_function is null or not has_function_privilege('authenticated',v_function,'EXECUTE') then
    raise exception 'Courier KYC RPC missing';
  end if;
  if has_function_privilege('anon',v_function,'EXECUTE') then
    raise exception 'Anonymous users must not submit courier KYC';
  end if;

  v_function := to_regprocedure('public.admin_review_courier(uuid,boolean,text)');
  if v_function is null or not has_function_privilege('authenticated',v_function,'EXECUTE') then
    raise exception 'Courier KYC admin review RPC missing';
  end if;
  if has_function_privilege('anon',v_function,'EXECUTE') then
    raise exception 'Anonymous users must not review couriers';
  end if;

  v_function := to_regprocedure('public.courier_wallet_summary()');
  if v_function is null or not has_function_privilege('authenticated',v_function,'EXECUTE') then
    raise exception 'Courier wallet summary RPC missing';
  end if;
  if has_function_privilege('anon',v_function,'EXECUTE') then
    raise exception 'Anonymous users must not read courier wallet summaries';
  end if;

  v_function := to_regprocedure('public.admin_reconcile_cod(uuid,text)');
  if v_function is null or not has_function_privilege('authenticated',v_function,'EXECUTE') then
    raise exception 'Admin COD reconciliation RPC missing';
  end if;
  if has_function_privilege('anon',v_function,'EXECUTE') then
    raise exception 'Anonymous users must not reconcile COD';
  end if;

  v_function := to_regprocedure('public.admin_mark_courier_settlement_paid(uuid,text)');
  if v_function is null or not has_function_privilege('authenticated',v_function,'EXECUTE') then
    raise exception 'Admin settlement RPC missing for authenticated role';
  end if;
  if has_function_privilege('anon',v_function,'EXECUTE') then
    raise exception 'Anonymous users must not call settlement RPC';
  end if;

  v_function := to_regprocedure('public.admin_verify_catalog_import_image_rights(uuid[],text)');
  if v_function is null
     or not has_function_privilege('authenticated',v_function,'EXECUTE')
     or has_function_privilege('anon',v_function,'EXECUTE')
     or (select prosecdef from pg_proc where oid=v_function) then
    raise exception 'Imported catalog image-rights verification must be SECURITY INVOKER and authenticated-only';
  end if;

  v_function := to_regprocedure('private.capture_jib_admin_audit_event()');
  if v_function is null
     or has_function_privilege('authenticated',v_function,'EXECUTE')
     or has_function_privilege('anon',v_function,'EXECUTE')
     or position('private.is_admin()' in pg_get_functiondef(v_function)) = 0
     or position('customer_phone' in pg_get_functiondef('private.jib_admin_audit_state(text,jsonb)'::regprocedure)) > 0
     or position('delivery_address' in pg_get_functiondef('private.jib_admin_audit_state(text,jsonb)'::regprocedure)) > 0
     or position('latitude' in pg_get_functiondef('private.jib_admin_audit_state(text,jsonb)'::regprocedure)) > 0
     or position('identity_document_path' in pg_get_functiondef('private.jib_admin_audit_state(text,jsonb)'::regprocedure)) > 0 then
    raise exception 'Manager audit capture must be private, guarded, and exclude customer/GPS/KYC PII';
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.delivery_settings'::regclass and tgname='jib_admin_audit_delivery_settings' and not tgisinternal) then
    raise exception 'Delivery settings manager audit trigger is missing';
  end if;

  v_function := to_regprocedure('public.get_delivery_quote(uuid,double precision,double precision)');
  if v_function is null
     or not has_function_privilege('anon',v_function,'EXECUTE')
     or not has_function_privilege('authenticated',v_function,'EXECUTE')
     or (select prosecdef from pg_proc where oid=v_function) is distinct from true
     or position('delivery_fee_enabled' in pg_get_functiondef(v_function)) = 0
     or position('is_branch_open_now' in pg_get_functiondef(v_function)) = 0
     or pg_get_function_result(v_function) not ilike '%estimated_distance_km%' then
    raise exception 'Public delivery quote must expose only guarded branch distance and fees';
  end if;

  v_function := to_regprocedure('private.auto_dispatch_accepted_orders()');
  if v_function is null or has_function_privilege('authenticated',v_function,'EXECUTE') then
    raise exception 'Internal auto-dispatch function must not be directly executable by clients';
  end if;

  v_function := to_regprocedure('public.courier_update_order_status(uuid,text)');
  if v_function is null
     or position('COURIER_NOT_APPROVED' in pg_get_functiondef(v_function)) = 0 then
    raise exception 'Courier order transitions must reject revoked/unapproved couriers';
  end if;

  v_function := to_regprocedure('public.courier_heartbeat(double precision,double precision,double precision)');
  if v_function is null then
    raise exception 'Courier GPS heartbeat function is missing';
  end if;
  if position('15seconds' in lower(regexp_replace(pg_get_functiondef(v_function),'[[:space:]]+','','g'))) = 0
     or position('is_approved=true' in lower(regexp_replace(pg_get_functiondef(v_function),'[[:space:]]+','','g'))) = 0
     or position('is_online=true' in lower(regexp_replace(pg_get_functiondef(v_function),'[[:space:]]+','','g'))) = 0
     or position('COURIER_NOT_ONLINE' in pg_get_functiondef(v_function)) = 0 then
    raise exception 'GPS heartbeat must be approved/online-only and server-throttled';
  end if;

  v_function := to_regprocedure('public.courier_ingest_location(text,double precision,double precision,double precision,timestamptz)');
  if v_function is null
     or not has_function_privilege('authenticated',v_function,'EXECUTE')
     or has_function_privilege('anon',v_function,'EXECUTE')
     or position('COURIER_NOT_ONLINE' in pg_get_functiondef(v_function)) = 0
     or position('v_is_online' in pg_get_functiondef(v_function)) = 0 then
    raise exception 'Native GPS history ingestion must require an approved courier on an active shift';
  end if;

  v_function := to_regprocedure('public.courier_set_online(boolean,double precision,double precision)');
  if v_function is null
     or position('COURIER_ALREADY_ONLINE' in pg_get_functiondef(v_function)) = 0
     or position('COURIER_HAS_ACTIVE_ORDERS' in pg_get_functiondef(v_function)) = 0
     or position('for update' in lower(pg_get_functiondef(v_function))) = 0
     or has_function_privilege('anon',v_function,'EXECUTE') then
    raise exception 'Courier online transition must be locked, authenticated-only, and protect active deliveries';
  end if;
end;
$jib$;

-- Simulate an authenticated non-manager identity without creating a user or
-- writing production data. All calls below must fail before any mutation.
do $jibsec$
declare
  v_unsafe text;
begin
  select string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', ', ')
    into v_unsafe
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and p.prokind='f'
    and p.prosecdef
    and p.oid <> 'public.get_delivery_quote(uuid,double precision,double precision)'::regprocedure
    and has_function_privilege('authenticated',p.oid,'EXECUTE')
    and (
      not coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%'
      or (has_function_privilege('anon',p.oid,'EXECUTE') and p.proname <> 'get_delivery_quote')
      or (p.proname like 'admin_%' and pg_get_functiondef(p.oid) not ilike '%private.is_admin()%')
      or (p.proname not like 'admin_%' and pg_get_functiondef(p.oid) not ilike '%auth.uid()%')
    );
  if v_unsafe is not null then
    raise exception 'Unsafe SECURITY DEFINER functions: %', v_unsafe;
  end if;
end;
$jibsec$;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claim.role','authenticated',true);

do $jibtest$
declare
  v_error text;
begin
  if private.is_admin() then
    raise exception 'A non-manager identity must not be recognised as manager';
  end if;

  if exists (select 1 from public.admin_users) then
    raise exception 'RLS exposed another user''s manager membership';
  end if;

  if exists (select 1 from public.store_branches) then
    raise exception 'Non-admin authenticated users must not read internal branch rows';
  end if;

  begin
    perform public.admin_update_branch_hours(gen_random_uuid(),true,'automatic','{}'::jsonb,'schedule');
    raise exception 'NON_ADMIN_BRANCH_HOURS_UNEXPECTEDLY_ALLOWED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%ADMIN_REQUIRED%' then raise; end if;
  end;

  begin
    perform public.admin_review_store(gen_random_uuid(),'approved');
    raise exception 'ADMIN_REVIEW_UNEXPECTEDLY_ALLOWED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%ADMIN_REQUIRED%' then raise; end if;
  end;

  begin
    perform public.courier_update_order_status(gen_random_uuid(),'picked_up');
    raise exception 'UNAPPROVED_COURIER_UPDATE_UNEXPECTEDLY_ALLOWED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%COURIER_NOT_APPROVED%' then raise; end if;
  end;

  begin
    perform public.courier_heartbeat(34.0,-6.8,10);
    raise exception 'NON_COURIER_HEARTBEAT_UNEXPECTEDLY_ALLOWED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%COURIER_NOT_APPROVED%' then raise; end if;
  end;

  begin
    perform public.courier_set_online(true,34.0,-6.8);
    raise exception 'UNAPPROVED_COURIER_ONLINE_UNEXPECTEDLY_ALLOWED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%COURIER_NOT_APPROVED%' then raise; end if;
  end;

  begin
    perform public.merchant_accept_order(gen_random_uuid());
    raise exception 'NON_MEMBER_MERCHANT_ACCEPT_UNEXPECTEDLY_ALLOWED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%ORDER_NOT_AVAILABLE_TO_MERCHANT%' then raise; end if;
  end;

  begin
    perform public.customer_cancel_order(gen_random_uuid());
    raise exception 'OTHER_CUSTOMER_CANCEL_UNEXPECTEDLY_ALLOWED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%ORDER_NOT_CANCELLABLE%' then raise; end if;
  end;
  if has_function_privilege('anon','public.create_order_idempotent(uuid,uuid,text,double precision,double precision,numeric,jsonb)','EXECUTE') then
    raise exception 'Anonymous users must not create idempotent orders';
  end if;
  if not has_function_privilege('authenticated','public.create_order_idempotent(uuid,uuid,text,double precision,double precision,numeric,jsonb)','EXECUTE') then
    raise exception 'Authenticated idempotent order RPC is missing';
  end if;
  if has_function_privilege('authenticated','public.create_order(uuid,text,double precision,double precision,numeric,jsonb)','EXECUTE') then
    raise exception 'Legacy non-idempotent order RPC must not remain callable';
  end if;
  if has_table_privilege('anon','private.order_request_keys','SELECT')
     or has_table_privilege('authenticated','private.order_request_keys','SELECT') then
    raise exception 'Order request keys must not be readable through client roles';
  end if;

  begin
    perform * from public.admin_list_audit_events(10);
    raise exception 'NON_ADMIN_AUDIT_READ_UNEXPECTEDLY_ALLOWED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%ADMIN_REQUIRED%' then raise; end if;
  end;

  begin
    perform public.admin_verify_catalog_import_image_rights(array[]::uuid[],'https://example.org/permission.pdf');
    raise exception 'NON_ADMIN_IMAGE_RIGHTS_VERIFICATION_UNEXPECTEDLY_ALLOWED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%ADMIN_REQUIRED%' then raise; end if;
  end;

  begin
    perform public.create_order_idempotent(null,null,null,null,null,null,'[]'::jsonb);
    raise exception 'ORDER_REQUEST_KEY_UNEXPECTEDLY_ACCEPTED';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error <> 'ORDER_REQUEST_KEY_REQUIRED' then
      raise;
    end if;
  end;
end;
$jibtest$;

reset role;

do $courier_fee_test$
begin
  if private.courier_fee_for_distance(5) <> 10
     or private.courier_fee_for_distance(5.01) <> 20
     or private.courier_fee_for_distance(13) <> 20
     or private.courier_fee_for_distance(13.01) <> 25 then
    raise exception 'Courier compensation bands must be 10/20/25 MAD at 5/13 km thresholds';
  end if;
end;
$courier_fee_test$;


do $native_location_security$
declare
  v_function regprocedure;
begin
  v_function := to_regprocedure('public.courier_ingest_location(text,double precision,double precision,double precision,timestamptz)');
  if v_function is null
     or not has_function_privilege('authenticated',v_function,'EXECUTE')
     or has_function_privilege('anon',v_function,'EXECUTE')
     or has_function_privilege('service_role',v_function,'EXECUTE') then
    raise exception 'Native courier location RPC must be authenticated-only';
  end if;

  if position('least(p_recorded_at,now())' in
       lower(regexp_replace(pg_get_functiondef(v_function),'[[:space:]]+','','g'))) = 0 then
    raise exception 'Live courier location timestamps must be clamped to server time';
  end if;

  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='private' and c.relname='courier_location_event_keys'
      and c.relrowsecurity=true
  ) then
    raise exception 'Private native location idempotency table must have RLS enabled';
  end if;

  if has_table_privilege('anon','private.courier_location_event_keys','SELECT')
     or has_table_privilege('authenticated','private.courier_location_event_keys','SELECT')
     or has_table_privilege('service_role','private.courier_location_event_keys','SELECT') then
    raise exception 'Clients must not read native location event keys';
  end if;

  if exists (
    select 1
    from pg_default_acl d
    cross join lateral aclexplode(d.defaclacl) a
    where d.defaclrole='postgres'::regrole
      and d.defaclnamespace='public'::regnamespace
      and d.defaclobjtype in ('r','S','f')
      and a.grantee in ('anon'::regrole,'authenticated'::regrole,'service_role'::regrole)
  ) then
    raise exception 'New public objects must not inherit broad Data API default grants';
  end if;

  if exists (
    select 1
    from pg_default_acl d
    cross join lateral aclexplode(d.defaclacl) a
    where d.defaclrole='postgres'::regrole
      and d.defaclnamespace=0
      and d.defaclobjtype='f'
      and a.grantee=0
      and a.privilege_type='EXECUTE'
  ) then
    raise exception 'New postgres-created functions must not inherit PUBLIC EXECUTE';
  end if;
end;
$native_location_security$;

-- Create a deterministic throwaway manager identity only inside this
-- rollback-only test transaction. This makes the audit check reproducible on
-- a clean Supabase Local database without relying on hosted project users.
INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'authenticated',
  'authenticated',
  'jib-local-admin@example.invalid',
  '',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"JIB Local Test Admin"}'::jsonb,
  now(),
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles(id, full_name)
VALUES ('11111111-1111-4111-8111-111111111111','JIB Local Test Admin')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.admin_users(user_id)
VALUES ('11111111-1111-4111-8111-111111111111')
ON CONFLICT (user_id) DO NOTHING;

-- Prove a real manager action creates an audit event while this whole test
-- transaction remains rollback-only. The delivery setting and test admin are
-- both restored by ROLLBACK.
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where user_id='11111111-1111-4111-8111-111111111111'),true);
select set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;

do $jib_audit_admin_test$
declare
  v_updated integer;
  v_events integer;
begin
  if not private.is_admin() then
    raise exception 'AUDIT_TEST_MANAGER_IDENTITY_NOT_RECOGNISED';
  end if;

  update public.delivery_settings
  set delivery_fee_enabled = NOT delivery_fee_enabled
  where singleton = TRUE;
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'AUDIT_TEST_DELIVERY_SETTING_NOT_UPDATED';
  end if;

  select count(*)::integer INTO v_events
  from public.admin_list_audit_events(100) e
  where e.entity_type='delivery_settings'
    and e.action='update'
    and e.after_state ? 'delivery_fee_enabled';
  if v_events < 1 then
    raise exception 'ADMIN_MUTATION_WAS_NOT_AUDITED';
  end if;
end;
$jib_audit_admin_test$;

reset role;

rollback;
