BEGIN;
SELECT plan(9);

SELECT has_column('public','catalog_import_products','image_visual_match_status');
SELECT has_column('public','catalog_import_products','image_source_type');
SELECT has_column('public','products','image_visual_match_status');
SELECT has_table('private','product_image_visual_reviews');
SELECT has_function('public','admin_approve_catalog_import_product_image', ARRAY['uuid','text','text','jsonb']);
SELECT has_function('public','admin_approve_operational_product_image', ARRAY['uuid','text','text','jsonb']);
SELECT ok(
  (SELECT reloptions @> ARRAY['security_invoker=true']
   FROM pg_class WHERE oid='public.customer_catalog_products'::regclass),
  'customer catalog image view remains security invoker'
);
SELECT ok(
  (SELECT reloptions @> ARRAY['security_barrier=true']
   FROM pg_class WHERE oid='public.customer_store_products'::regclass),
  'operational customer image view remains security barrier'
);
SELECT ok(
  NOT has_function_privilege('anon','public.admin_approve_catalog_import_product_image(uuid,text,text,jsonb)','EXECUTE'),
  'anonymous users cannot approve imported product images'
);

SELECT * FROM finish();
ROLLBACK;
