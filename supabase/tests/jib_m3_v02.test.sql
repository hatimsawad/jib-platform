-- M3 v0.2 database assertions. All fixtures are local and rollback-only.
BEGIN;

CREATE TEMP TABLE m3_results(test_name text PRIMARY KEY, passed boolean NOT NULL) ON COMMIT DROP;

INSERT INTO auth.users(
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
)
VALUES(
  '71000000-0000-4000-8000-000000000001',
  'authenticated','authenticated','jib-m3-test-owner@example.invalid','',now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"JIB M3 Test Owner"}'::jsonb,now(),now()
)
ON CONFLICT(id) DO NOTHING;

INSERT INTO public.brands(id,name,slug,code,category,status,markup_enabled,markup_dh)
VALUES
 ('72000000-0000-4000-8000-000000000001','M3 Brand One','m3-brand-one','M3B1','restaurant','approved',true,2),
 ('72000000-0000-4000-8000-000000000002','M3 Brand Two','m3-brand-two','M3B2','restaurant','hidden',false,0)
ON CONFLICT(id) DO NOTHING;

INSERT INTO public.brand_products(id,brand_id,name,slug,code,category,status,markup_enabled,markup_dh)
VALUES
 ('73000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001','M3 Canonical Product','m3-canonical-product','M3P1','food','approved',true,3),
 ('73000000-0000-4000-8000-000000000002','72000000-0000-4000-8000-000000000002','M3 Hidden Product','m3-hidden-product','M3P2','food','hidden',false,0)
ON CONFLICT(id) DO NOTHING;

INSERT INTO public.stores(id,owner_id,name,category,city,status,brand_id)
VALUES(
 '74000000-0000-4000-8000-000000000001',
 '71000000-0000-4000-8000-000000000001',
 'M3 Test Store','restaurant','Rabat','approved',
 '72000000-0000-4000-8000-000000000001'
)
ON CONFLICT(id) DO NOTHING;

INSERT INTO public.store_branches(id,store_id,name,address,city,latitude,longitude,status,is_open)
VALUES(
 '75000000-0000-4000-8000-000000000001',
 '74000000-0000-4000-8000-000000000001',
 'M3 Test Branch','M3 test address','Rabat',34.0200,-6.8400,'approved',true
)
ON CONFLICT(id) DO NOTHING;

INSERT INTO public.products(
 id,store_id,name,category,price_mad,status,is_available,brand_product_id,markup_enabled,markup_dh
)
VALUES(
 '76000000-0000-4000-8000-000000000001',
 '74000000-0000-4000-8000-000000000001',
 'M3 Operational Product','food',50,'approved',true,
 '73000000-0000-4000-8000-000000000001',true,5
)
ON CONFLICT(id) DO NOTHING;

-- Pricing schedule is exactly four contiguous distance bands and preserves the agreed amounts.
INSERT INTO pg_temp.m3_results
SELECT 'one active pricing version with four tiers',
  (SELECT count(*)=4
   FROM public.delivery_pricing_versions v
   JOIN public.delivery_pricing_tiers t ON t.version_id=v.id
   WHERE v.status='active' AND v.effective_from<=now()
     AND (v.effective_to IS NULL OR v.effective_to>now()));

INSERT INTO pg_temp.m3_results
SELECT 'customer pricing 5/5.01/13/13.01/20/20.01',
  (SELECT customer_fee_mad FROM private.delivery_pricing_for_distance(5))=12
  AND (SELECT customer_fee_mad FROM private.delivery_pricing_for_distance(5.01))=22
  AND (SELECT customer_fee_mad FROM private.delivery_pricing_for_distance(13))=22
  AND (SELECT customer_fee_mad FROM private.delivery_pricing_for_distance(13.01))=30
  AND (SELECT customer_fee_mad FROM private.delivery_pricing_for_distance(20))=30
  AND (SELECT customer_fee_mad FROM private.delivery_pricing_for_distance(20.01))=50;

INSERT INTO pg_temp.m3_results
SELECT 'courier pricing 5/5.01/13/13.01',
  (SELECT courier_fee_mad FROM private.delivery_pricing_for_distance(5))=10
  AND (SELECT courier_fee_mad FROM private.delivery_pricing_for_distance(5.01))=20
  AND (SELECT courier_fee_mad FROM private.delivery_pricing_for_distance(13))=20
  AND (SELECT courier_fee_mad FROM private.delivery_pricing_for_distance(13.01))=25;

INSERT INTO pg_temp.m3_results
SELECT 'delivery checkout remains disabled pending frontend rollout',
  NOT (SELECT delivery_fee_enabled FROM public.delivery_settings WHERE singleton=true);

-- Markup precedence: product > canonical brand product > brand; never sum them.
INSERT INTO pg_temp.m3_results
SELECT 'product markup overrides brand-product and brand',
  private.resolve_product_markup(
    '76000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001'
  )=5;

UPDATE public.products SET markup_enabled=false,markup_dh=0
WHERE id='76000000-0000-4000-8000-000000000001';

INSERT INTO pg_temp.m3_results
SELECT 'brand-product markup overrides brand markup',
  private.resolve_product_markup(
    '76000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001'
  )=3;

UPDATE public.brand_products SET markup_enabled=false,markup_dh=0
WHERE id='73000000-0000-4000-8000-000000000001';

INSERT INTO pg_temp.m3_results
SELECT 'brand markup is fallback when product and brand-product markup are disabled',
  private.resolve_product_markup(
    '76000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001'
  )=2;

UPDATE public.brands SET markup_enabled=false,markup_dh=0
WHERE id='72000000-0000-4000-8000-000000000001';

INSERT INTO pg_temp.m3_results
SELECT 'all markups disabled returns zero',
  private.resolve_product_markup(
    '76000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001'
  )=0;

INSERT INTO pg_temp.m3_results
SELECT 'all three markup defaults are off and zero',
  (SELECT NOT markup_enabled AND markup_dh=0 FROM public.brands WHERE id='72000000-0000-4000-8000-000000000002')
  AND (SELECT NOT markup_enabled AND markup_dh=0 FROM public.brand_products WHERE id='73000000-0000-4000-8000-000000000002');

-- Valid confirmed branch offer is accepted; mismatched store/brand pairing is rejected by trigger.
INSERT INTO public.branch_product_offers(
 store_id,branch_id,brand_id,brand_product_id,operational_product_id,
 price_mad,price_source_status,is_available,confirmed_at,confirmed_by
)
VALUES(
 '74000000-0000-4000-8000-000000000001',
 '75000000-0000-4000-8000-000000000001',
 '72000000-0000-4000-8000-000000000001',
 '73000000-0000-4000-8000-000000000001',
 '76000000-0000-4000-8000-000000000001',
 50,'merchant_confirmed',true,now(),'71000000-0000-4000-8000-000000000001'
);

INSERT INTO pg_temp.m3_results
SELECT 'valid branch offer stored with merchant confirmation',
  EXISTS (
    SELECT 1 FROM public.branch_product_offers
    WHERE branch_id='75000000-0000-4000-8000-000000000001'
      AND brand_product_id='73000000-0000-4000-8000-000000000001'
      AND price_source_status='merchant_confirmed'
      AND confirmed_by='71000000-0000-4000-8000-000000000001'
  );

DO $offer_guard$
BEGIN
  BEGIN
    INSERT INTO public.branch_product_offers(
      store_id,branch_id,brand_id,brand_product_id,price_mad,
      price_source_status,is_available,confirmed_at,confirmed_by
    )
    VALUES(
      '74000000-0000-4000-8000-000000000001',
      '75000000-0000-4000-8000-000000000001',
      '72000000-0000-4000-8000-000000000002',
      '73000000-0000-4000-8000-000000000002',
      20,'merchant_confirmed',true,now(),'71000000-0000-4000-8000-000000000001'
    );
    RAISE EXCEPTION 'EXPECTED_OFFER_RELATIONSHIP_REJECTION';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT IN ('OFFER_STORE_BRAND_MISMATCH','EXPECTED_OFFER_RELATIONSHIP_REJECTION') THEN
      RAISE;
    END IF;
    IF SQLERRM='EXPECTED_OFFER_RELATIONSHIP_REJECTION' THEN
      RAISE;
    END IF;
  END;
END;
$offer_guard$;

INSERT INTO pg_temp.m3_results
SELECT 'offer table has composite branch/store and brand/product constraints',
  EXISTS (SELECT 1 FROM pg_constraint WHERE conname='branch_product_offers_branch_store_fk')
  AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname='branch_product_offers_brand_product_fk')
  AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname='branch_product_offers_operational_product_fk');

-- Immutable order snapshots and the canonical pricing version are present.
INSERT INTO pg_temp.m3_results
SELECT 'order and order-item snapshots exist',
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='pricing_version_id')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='markup_total_mad')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='product_name_snapshot')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='unit_price_snapshot')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='options_snapshot')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='markup_applied_snapshot');

-- All new manager-owned tables keep RLS on; clients cannot write directly.
INSERT INTO pg_temp.m3_results
SELECT 'RLS enabled on all manager-owned tables',
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.brands'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.brand_products'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.branch_product_offers'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.featured_offers'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_pricing_versions'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_pricing_tiers'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.product_image_assets'::regclass);

INSERT INTO pg_temp.m3_results
SELECT 'anon cannot directly mutate brands or delivery tariffs',
  NOT has_table_privilege('anon','public.brands','INSERT')
  AND NOT has_table_privilege('anon','public.delivery_pricing_tiers','INSERT');

INSERT INTO pg_temp.m3_results
SELECT 'admin RPCs are authenticated-only, not anon-callable',
  NOT has_function_privilege('anon','public.admin_upsert_brand(uuid,text,text,text,text,text)','EXECUTE')
  AND has_function_privilege('authenticated','public.admin_upsert_brand(uuid,text,text,text,text,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.admin_publish_delivery_pricing_version(text,timestamp with time zone,jsonb)','EXECUTE')
  AND has_function_privilege('authenticated','public.admin_publish_delivery_pricing_version(text,timestamp with time zone,jsonb)','EXECUTE');

INSERT INTO pg_temp.m3_results
SELECT 'image Storage bucket is private and supports reviewed assets',
  (SELECT NOT public FROM storage.buckets WHERE id='product-images')
  AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='product_images_approved_asset_read')
  AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='product_images_member_or_admin_upload');

INSERT INTO pg_temp.m3_results
SELECT 'image rights workflow requires reviewed evidence',
  EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.product_image_assets'::regclass AND conname='product_image_asset_approval_evidence')
  AND has_function_privilege('authenticated','public.admin_review_product_image_asset(uuid,boolean,text,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.admin_review_product_image_asset(uuid,boolean,text,text)','EXECUTE');

INSERT INTO pg_temp.m3_results
SELECT 'all legacy catalog order RPCs are read-only to clients',
  NOT has_function_privilege('authenticated','public.create_catalog_order(text,text,text,text,jsonb)','EXECUTE')
  AND NOT has_function_privilege('anon','public.create_catalog_order(text,text,text,text,jsonb)','EXECUTE')
  AND NOT has_function_privilege('authenticated','public.create_catalog_order(text,text,text,text,double precision,double precision,jsonb)','EXECUTE')
  AND NOT has_function_privilege('anon','public.create_catalog_order(text,text,text,text,double precision,double precision,jsonb)','EXECUTE');

-- The initial baseline price schedule is audited. Audit rows are also created for later manager actions.
INSERT INTO pg_temp.m3_results
SELECT 'authenticated order participants can read safe order columns under RLS; GPS and anon reads denied',
  has_column_privilege('authenticated','public.orders','id','SELECT')
  AND has_column_privilege('authenticated','public.orders','status','SELECT')
  AND has_column_privilege('authenticated','public.orders','delivery_address','SELECT')
  AND NOT has_column_privilege('authenticated','public.orders','customer_latitude','SELECT')
  AND NOT has_column_privilege('authenticated','public.orders','customer_longitude','SELECT')
  AND NOT has_column_privilege('anon','public.orders','id','SELECT')
  AND has_table_privilege('authenticated','public.order_items','SELECT')
  AND NOT has_table_privilege('anon','public.order_items','SELECT')
  AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='orders' AND policyname='orders_read_participants')
  AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='order_items' AND policyname='order_items_read_participant');

INSERT INTO pg_temp.m3_results
SELECT 'legacy catalog order tables are read-only to client roles',
  NOT has_table_privilege('anon','public.catalog_orders','INSERT')
  AND NOT has_table_privilege('anon','public.catalog_orders','UPDATE')
  AND NOT has_table_privilege('anon','public.catalog_orders','DELETE')
  AND NOT has_table_privilege('authenticated','public.catalog_orders','INSERT')
  AND NOT has_table_privilege('authenticated','public.catalog_orders','UPDATE')
  AND NOT has_table_privilege('authenticated','public.catalog_orders','DELETE')
  AND NOT has_table_privilege('anon','public.catalog_order_items','INSERT')
  AND NOT has_table_privilege('authenticated','public.catalog_order_items','INSERT');

INSERT INTO pg_temp.m3_results
SELECT 'pricing version and tier audit rows created',
  (SELECT count(*) FROM private.delivery_pricing_audit WHERE version_id='60000000-0000-4000-8000-000000000001') >= 5;

DO $verify$
DECLARE v_total integer; v_failed integer; v_failures text;
BEGIN
  SELECT count(*) INTO v_total FROM pg_temp.m3_results;
  SELECT count(*) INTO v_failed FROM pg_temp.m3_results WHERE passed IS NOT TRUE;
  SELECT string_agg(test_name,'; ' ORDER BY test_name)
    INTO v_failures FROM pg_temp.m3_results WHERE passed IS NOT TRUE;
  RAISE NOTICE 'M3_V02_TEST_TOTAL=%',v_total;
  RAISE NOTICE 'M3_V02_TEST_PASSED=%',v_total-v_failed;
  IF v_failed>0 THEN RAISE EXCEPTION 'M3_V02_TEST_FAILED=%: %',v_failed,v_failures; END IF;
END;
$verify$;

ROLLBACK;
