\set ON_ERROR_STOP on
BEGIN;

-- TEST ONLY: this script runs after supabase db reset in an ephemeral Local DB.
-- It must never be run against a hosted/Production project.

-- Create ephemeral local-only Auth identities with bcrypt hashes; passwords are generated per run.
INSERT INTO auth.users
  (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
   confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,
   phone_change,phone_change_token,reauthentication_token,
   raw_app_meta_data,raw_user_meta_data,created_at,updated_at,is_sso_user,is_anonymous)
VALUES
  ('00000000-0000-0000-0000-000000000000'::uuid, :'admin_id'::uuid, 'authenticated', 'authenticated', :'admin_email',
   extensions.crypt(:'admin_password', extensions.gen_salt('bf',10)), now(),
   '', '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}'::jsonb,
   jsonb_build_object('sub', :'admin_id', 'email', :'admin_email', 'phone', '+212600000004', 'full_name','JIB E2E TEST Admin','email_verified',true,'phone_verified',false,'test_only',true), now(), now(), false, false),
  ('00000000-0000-0000-0000-000000000000'::uuid, :'customer_id'::uuid, 'authenticated', 'authenticated', :'customer_email',
   extensions.crypt(:'customer_password', extensions.gen_salt('bf',10)), now(),
   '', '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}'::jsonb,
   jsonb_build_object('sub', :'customer_id', 'email', :'customer_email', 'phone', :'customer_phone', 'full_name','JIB E2E TEST Customer','email_verified',true,'phone_verified',false,'test_only',true), now(), now(), false, false),
  ('00000000-0000-0000-0000-000000000000'::uuid, :'merchant_id'::uuid, 'authenticated', 'authenticated', :'merchant_email',
   extensions.crypt(:'merchant_password', extensions.gen_salt('bf',10)), now(),
   '', '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}'::jsonb,
   jsonb_build_object('sub', :'merchant_id', 'email', :'merchant_email', 'phone', '+212600000002', 'full_name','JIB E2E TEST Merchant','email_verified',true,'phone_verified',false,'test_only',true), now(), now(), false, false),
  ('00000000-0000-0000-0000-000000000000'::uuid, :'courier_id'::uuid, 'authenticated', 'authenticated', :'courier_email',
   extensions.crypt(:'courier_password', extensions.gen_salt('bf',10)), now(),
   '', '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}'::jsonb,
   jsonb_build_object('sub', :'courier_id', 'email', :'courier_email', 'phone', '+212600000003', 'full_name','JIB E2E TEST Courier','email_verified',true,'phone_verified',false,'test_only',true), now(), now(), false, false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities
  (provider_id,user_id,identity_data,provider,created_at,updated_at)
VALUES
  (:'admin_id', :'admin_id'::uuid, jsonb_build_object('sub', :'admin_id', 'email', :'admin_email', 'email_verified', true), 'email', now(), now()),
  (:'customer_id', :'customer_id'::uuid, jsonb_build_object('sub', :'customer_id', 'email', :'customer_email', 'email_verified', true), 'email', now(), now()),
  (:'merchant_id', :'merchant_id'::uuid, jsonb_build_object('sub', :'merchant_id', 'email', :'merchant_email', 'email_verified', true), 'email', now(), now()),
  (:'courier_id', :'courier_id'::uuid, jsonb_build_object('sub', :'courier_id', 'email', :'courier_email', 'email_verified', true), 'email', now(), now())
ON CONFLICT (provider_id,provider) DO NOTHING;

\echo AUTH_SEED_DIAGNOSTICS
SELECT 'admin' AS role, email, email_confirmed_at IS NOT NULL AS email_confirmed,
       left(encrypted_password,7) AS hash_prefix,
       extensions.crypt(:'admin_password', encrypted_password) = encrypted_password AS password_hash_matches,
       EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id=u.id AND i.provider='email') AS email_identity_exists
FROM auth.users u WHERE id=:'admin_id'::uuid;
INSERT INTO public.profiles (id, full_name, phone)
VALUES
  (:'admin_id'::uuid, 'JIB E2E TEST Admin', '+212600000004'),
  (:'customer_id'::uuid, 'JIB E2E TEST Customer', :'customer_phone'),
  (:'merchant_id'::uuid, 'JIB E2E TEST Merchant', '+212600000002'),
  (:'courier_id'::uuid, 'JIB E2E TEST Courier', '+212600000003')
ON CONFLICT (id) DO UPDATE
SET full_name = EXCLUDED.full_name,
    phone = EXCLUDED.phone;

INSERT INTO public.admin_users (user_id)
VALUES (:'admin_id'::uuid)
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.brands (id, name, slug, code, category, status)
VALUES (:'brand_id'::uuid, 'McDonald''s — JIB E2E TEST ONLY',
        'mcdonalds-jib-e2e-test', 'MCD-JIB-E2E-TEST', 'restaurant', 'approved')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.stores
  (id, owner_id, name, category, city, status, brand_id, slug, code)
VALUES
  (:'store_id'::uuid, :'merchant_id'::uuid, 'McDonald''s Rabat — JIB E2E TEST ONLY',
   'restaurant', 'Rabat', 'approved', :'brand_id'::uuid,
   'mcdonalds-rabat-jib-e2e-test', 'MCD-RABAT-JIB-E2E')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.store_members (store_id, user_id, member_role)
VALUES (:'store_id'::uuid, :'merchant_id'::uuid, 'owner')
ON CONFLICT (store_id, user_id) DO NOTHING;

INSERT INTO public.store_branches
  (id, store_id, name, address, city, latitude, longitude, status, is_open,
   hours_mode, timezone, availability_override, slug, code)
VALUES
  (:'branch_id'::uuid, :'store_id'::uuid, 'Rabat Ville Centre — JIB E2E TEST ONLY',
   'TEST ONLY — Rabat Ville Centre, Rabat, Morocco', 'Rabat', 34.017511, -6.834716,
   'approved', true, 'automatic', 'Africa/Casablanca', 'open',
   'rabat-centre-jib-e2e-test', 'MCD-RABAT-E2E-01'),
  (:'branch_2_id'::uuid, :'store_id'::uuid, 'Hay Riad — JIB E2E TEST ONLY',
   'TEST ONLY — Hay Riad, Rabat, Morocco', 'Rabat', 33.95309, -6.85455,
   'approved', true, 'automatic', 'Africa/Casablanca', 'open',
   'rabat-hay-riad-jib-e2e-test', 'MCD-RABAT-E2E-02')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.brand_products
  (id, brand_id, name, slug, code, category, status)
VALUES
  (:'brand_product_1'::uuid, :'brand_id'::uuid, 'TEST ONLY Big Burger', 'test-only-big-burger', 'TEST-BIG-BURGER', 'burger', 'approved'),
  (:'brand_product_2'::uuid, :'brand_id'::uuid, 'TEST ONLY Chicken Burger', 'test-only-chicken-burger', 'TEST-CHICKEN-BURGER', 'burger', 'approved'),
  (:'brand_product_3'::uuid, :'brand_id'::uuid, 'TEST ONLY Fries', 'test-only-fries', 'TEST-FRIES', 'side', 'approved'),
  (:'brand_product_4'::uuid, :'brand_id'::uuid, 'TEST ONLY Nuggets', 'test-only-nuggets', 'TEST-NUGGETS', 'side', 'approved'),
  (:'brand_product_5'::uuid, :'brand_id'::uuid, 'TEST ONLY Water', 'test-only-water', 'TEST-WATER', 'drink', 'approved')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products
  (id, store_id, name, category, price_mad, status, is_available, brand_product_id, slug, code)
VALUES
  (:'product_1'::uuid, :'store_id'::uuid, 'TEST ONLY Big Burger', 'burger', 27.00, 'approved', true, :'brand_product_1'::uuid, 'test-only-big-burger', 'TEST-PROD-BIG-BURGER'),
  (:'product_2'::uuid, :'store_id'::uuid, 'TEST ONLY Chicken Burger', 'burger', 39.00, 'approved', true, :'brand_product_2'::uuid, 'test-only-chicken-burger', 'TEST-PROD-CHICKEN-BURGER'),
  (:'product_3'::uuid, :'store_id'::uuid, 'TEST ONLY Fries', 'side', 18.00, 'approved', true, :'brand_product_3'::uuid, 'test-only-fries', 'TEST-PROD-FRIES'),
  (:'product_4'::uuid, :'store_id'::uuid, 'TEST ONLY Nuggets', 'side', 25.00, 'approved', true, :'brand_product_4'::uuid, 'test-only-nuggets', 'TEST-PROD-NUGGETS'),
  (:'product_5'::uuid, :'store_id'::uuid, 'TEST ONLY Water', 'drink', 10.00, 'approved', true, :'brand_product_5'::uuid, 'test-only-water', 'TEST-PROD-WATER')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.branch_product_offers
  (store_id, branch_id, brand_id, brand_product_id, operational_product_id,
   price_mad, price_source_status, is_available, confirmed_at, confirmed_by)
VALUES
  (:'store_id'::uuid, :'branch_id'::uuid, :'brand_id'::uuid, :'brand_product_1'::uuid, :'product_1'::uuid, 27.00, 'merchant_confirmed', true, now(), :'merchant_id'::uuid),
  (:'store_id'::uuid, :'branch_id'::uuid, :'brand_id'::uuid, :'brand_product_2'::uuid, :'product_2'::uuid, 39.00, 'merchant_confirmed', true, now(), :'merchant_id'::uuid),
  (:'store_id'::uuid, :'branch_id'::uuid, :'brand_id'::uuid, :'brand_product_3'::uuid, :'product_3'::uuid, 18.00, 'merchant_confirmed', true, now(), :'merchant_id'::uuid),
  (:'store_id'::uuid, :'branch_id'::uuid, :'brand_id'::uuid, :'brand_product_4'::uuid, :'product_4'::uuid, 25.00, 'merchant_confirmed', true, now(), :'merchant_id'::uuid),
  (:'store_id'::uuid, :'branch_id'::uuid, :'brand_id'::uuid, :'brand_product_5'::uuid, :'product_5'::uuid, 10.00, 'merchant_confirmed', true, now(), :'merchant_id'::uuid)
ON CONFLICT (branch_id, brand_product_id) DO NOTHING;

-- TEST ONLY: required product modifier for end-to-end validation and immutable snapshots.
INSERT INTO public.product_option_groups
  (id, product_id, title, selection_type, is_required, min_select, max_select, display_order, is_active)
VALUES
  (:'product_option_group_id'::uuid, :'product_2'::uuid, 'TEST ONLY required choice', 'single', true, 1, 1, 0, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.product_options
  (id, group_id, name, price_delta_mad, display_order, is_active)
VALUES
  (:'product_option_id'::uuid, :'product_option_group_id'::uuid, 'TEST ONLY Extra Cheese', 3.00, 0, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.courier_profiles
  (user_id, legal_name, identity_document_path, kyc_status, city, vehicle_type, is_approved, is_online)
VALUES
  (:'courier_id'::uuid, 'JIB E2E TEST Courier', 'test-only/kyc-placeholder.png',
   'approved', 'Rabat', 'bicycle', true, false)
ON CONFLICT (user_id) DO UPDATE
SET kyc_status='approved', is_approved=true, is_online=false, city='Rabat',
    current_latitude=NULL, current_longitude=NULL, last_seen_at=NULL;

UPDATE public.delivery_settings
SET delivery_fee_enabled = true, updated_at = now()
WHERE singleton = true;

COMMIT;
