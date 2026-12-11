-- JIB pilot role-isolation matrix.
-- All fixtures and assertions execute in one transaction and are rolled back.
BEGIN;

CREATE TEMP TABLE rls_matrix_results (
  test_name text PRIMARY KEY,
  passed boolean NOT NULL
) ON COMMIT DROP;
GRANT INSERT ON TABLE rls_matrix_results TO anon, authenticated;

-- Test-only identities. The auth trigger creates matching public.profiles rows.
INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
VALUES
  ('20000000-0000-4000-8000-000000000001','authenticated','authenticated','jib-rls-customer-1@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"RLS Customer One"}'::jsonb,now(),now()),
  ('20000000-0000-4000-8000-000000000002','authenticated','authenticated','jib-rls-customer-2@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"RLS Customer Two"}'::jsonb,now(),now()),
  ('20000000-0000-4000-8000-000000000003','authenticated','authenticated','jib-rls-merchant-1@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"RLS Merchant One"}'::jsonb,now(),now()),
  ('20000000-0000-4000-8000-000000000004','authenticated','authenticated','jib-rls-merchant-2@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"RLS Merchant Two"}'::jsonb,now(),now()),
  ('20000000-0000-4000-8000-000000000005','authenticated','authenticated','jib-rls-courier-1@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"RLS Courier One"}'::jsonb,now(),now()),
  ('20000000-0000-4000-8000-000000000006','authenticated','authenticated','jib-rls-courier-2@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"RLS Courier Two"}'::jsonb,now(),now()),
  ('20000000-0000-4000-8000-000000000007','authenticated','authenticated','jib-rls-admin@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"RLS Test Admin"}'::jsonb,now(),now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.admin_users(user_id)
VALUES ('20000000-0000-4000-8000-000000000007')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.stores(id,owner_id,name,category,city,status)
VALUES
  ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','RLS Store One','restaurant','Rabat','approved'),
  ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000004','RLS Store Two','restaurant','Rabat','approved')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.store_branches(id,store_id,name,address,city,latitude,longitude,status,is_open)
VALUES
  ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','RLS Branch One','Test address one','Rabat',34.0200,-6.8400,'approved',true),
  ('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','RLS Branch Two','Test address two','Rabat',34.0300,-6.8300,'approved',true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.courier_profiles(
  user_id,legal_name,identity_document_path,kyc_status,city,vehicle_type,is_approved,is_online
)
VALUES
  ('20000000-0000-4000-8000-000000000005','RLS Courier One','local-test/courier-one.pdf','approved','Rabat','motorcycle',true,false),
  ('20000000-0000-4000-8000-000000000006','RLS Courier Two','local-test/courier-two.pdf','approved','Rabat','motorcycle',true,false)
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.orders(
  id,customer_id,customer_phone,store_id,branch_id,courier_id,status,payment_method,payment_status,
  delivery_address,customer_latitude,customer_longitude,estimated_distance_km,
  subtotal_mad,delivery_fee_mad,total_mad,courier_fee_mad
)
VALUES (
  '50000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000002',
  '+212600000002',
  '30000000-0000-4000-8000-000000000002',
  '40000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000006',
  'assigned','cash_on_delivery','pending',
  'RLS test customer address',34.0400,-6.8200,2.00,80.00,12.00,92.00,10.00
)
ON CONFLICT (id) DO NOTHING;

-- ANON: direct access to operational orders and KYC must not be granted.
SET LOCAL ROLE anon;
INSERT INTO pg_temp.rls_matrix_results
SELECT 'anon cannot SELECT orders table', NOT has_table_privilege('anon','public.orders','SELECT');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'anon cannot SELECT courier KYC table', NOT has_table_privilege('anon','public.courier_profiles','SELECT');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'anon cannot execute idempotent order RPC',
  NOT has_function_privilege('anon','public.create_order_idempotent(uuid,uuid,text,double precision,double precision,numeric,jsonb)','EXECUTE');
RESET ROLE;

-- CUSTOMER ONE: must not see another customer order/profile, another KYC record,
-- another store membership, or manager membership.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
INSERT INTO pg_temp.rls_matrix_results
SELECT 'customer one cannot read customer two order', NOT EXISTS(SELECT 1 FROM public.orders WHERE id='50000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'customer one cannot read customer two profile', NOT EXISTS(SELECT 1 FROM public.profiles WHERE id='20000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'customer one cannot read courier two KYC', NOT EXISTS(SELECT 1 FROM public.courier_profiles WHERE user_id='20000000-0000-4000-8000-000000000006');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'customer one cannot read merchant two membership', NOT EXISTS(SELECT 1 FROM public.store_members WHERE store_id='30000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'customer one cannot read admin membership', NOT EXISTS(SELECT 1 FROM public.admin_users WHERE user_id='20000000-0000-4000-8000-000000000007');
RESET ROLE;

-- CUSTOMER TWO: can see its own order, but not customer one's order.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
INSERT INTO pg_temp.rls_matrix_results
SELECT 'customer two can read own order', EXISTS(SELECT 1 FROM public.orders WHERE id='50000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'customer two cannot read customer one profile', NOT EXISTS(SELECT 1 FROM public.profiles WHERE id='20000000-0000-4000-8000-000000000001');
RESET ROLE;

-- MERCHANT ONE: store membership is self-scoped; its membership cannot be used
-- to read another store's memberships or orders.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
INSERT INTO pg_temp.rls_matrix_results
SELECT 'merchant one can read own membership', EXISTS(SELECT 1 FROM public.store_members WHERE store_id='30000000-0000-4000-8000-000000000001');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'merchant one cannot read merchant two membership', NOT EXISTS(SELECT 1 FROM public.store_members WHERE store_id='30000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'merchant one cannot read merchant two order', NOT EXISTS(SELECT 1 FROM public.orders WHERE id='50000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'merchant one cannot read courier two KYC', NOT EXISTS(SELECT 1 FROM public.courier_profiles WHERE user_id='20000000-0000-4000-8000-000000000006');
RESET ROLE;

-- MERCHANT TWO: own store membership gives access to its own store order.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000004',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
INSERT INTO pg_temp.rls_matrix_results
SELECT 'merchant two can read own membership', EXISTS(SELECT 1 FROM public.store_members WHERE store_id='30000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'merchant two can read own store order', EXISTS(SELECT 1 FROM public.orders WHERE id='50000000-0000-4000-8000-000000000002');
RESET ROLE;

-- COURIER ONE: an order assigned to courier two is invisible; own KYC is visible.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000005',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
INSERT INTO pg_temp.rls_matrix_results
SELECT 'courier one cannot read order assigned to courier two', NOT EXISTS(SELECT 1 FROM public.orders WHERE id='50000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'courier one cannot read courier two KYC', NOT EXISTS(SELECT 1 FROM public.courier_profiles WHERE user_id='20000000-0000-4000-8000-000000000006');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'courier one can read own KYC', EXISTS(SELECT 1 FROM public.courier_profiles WHERE user_id='20000000-0000-4000-8000-000000000005');
RESET ROLE;

-- COURIER TWO: the assigned order and own KYC are visible.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000006',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
INSERT INTO pg_temp.rls_matrix_results
SELECT 'courier two can read assigned order', EXISTS(SELECT 1 FROM public.orders WHERE id='50000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'courier two can read own KYC', EXISTS(SELECT 1 FROM public.courier_profiles WHERE user_id='20000000-0000-4000-8000-000000000006');
RESET ROLE;

-- ADMIN: manager identity is the only role allowed to read all test records.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000007',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
INSERT INTO pg_temp.rls_matrix_results
SELECT 'admin can read both test stores', (SELECT count(*) FROM public.stores WHERE id IN ('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002')) = 2;
INSERT INTO pg_temp.rls_matrix_results
SELECT 'admin can read test order', EXISTS(SELECT 1 FROM public.orders WHERE id='50000000-0000-4000-8000-000000000002');
INSERT INTO pg_temp.rls_matrix_results
SELECT 'admin can read both courier KYC rows', (SELECT count(*) FROM public.courier_profiles WHERE user_id IN ('20000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000006')) = 2;
INSERT INTO pg_temp.rls_matrix_results
SELECT 'admin can read both store memberships', (SELECT count(*) FROM public.store_members WHERE store_id IN ('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002')) = 2;
RESET ROLE;

DO $verify$
DECLARE
  v_total integer;
  v_failed integer;
  v_failures text;
BEGIN
  SELECT count(*) INTO v_total FROM pg_temp.rls_matrix_results;
  SELECT count(*) INTO v_failed FROM pg_temp.rls_matrix_results WHERE passed IS NOT TRUE;
  SELECT string_agg(test_name, '; ' ORDER BY test_name)
    INTO v_failures FROM pg_temp.rls_matrix_results WHERE passed IS NOT TRUE;
  RAISE NOTICE 'RLS_MATRIX_TOTAL=%',v_total;
  RAISE NOTICE 'RLS_MATRIX_PASSED=%',v_total-v_failed;
  IF v_failed > 0 THEN
    RAISE EXCEPTION 'RLS_MATRIX_FAILED=%: %',v_failed,v_failures;
  END IF;
END;
$verify$;

ROLLBACK;
