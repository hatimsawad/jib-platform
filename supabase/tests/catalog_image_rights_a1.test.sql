-- A1 security regression test.
-- Run after applying the A1 migration in a disposable/test database.
BEGIN;

DO $test$
DECLARE
  v_definition text;
  v_function oid;
BEGIN
  v_function := to_regprocedure('private.customer_catalog_products()');
  IF v_function IS NULL THEN
    RAISE EXCEPTION 'A1: private.customer_catalog_products() is missing';
  END IF;

  SELECT pg_get_functiondef(v_function) INTO v_definition;

  IF position('image_rights_status' IN v_definition) = 0
     OR position('image_rights_evidence' IN v_definition) = 0
     OR position('image_rights_verified_at' IN v_definition) = 0
     OR position('image_rights_verified_by' IN v_definition) = 0
     OR position('licensed' IN v_definition) = 0
     OR position('merchant_supplied' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'A1: customer catalogue image projection is missing one or more rights checks';
  END IF;

  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_function) THEN
    RAISE EXCEPTION 'A1: existing private projection SECURITY DEFINER property unexpectedly changed';
  END IF;
END;
$test$;

-- Validate the actual customer-facing API projection under both client roles.
SET LOCAL ROLE anon;
DO $anon_test$
DECLARE
  v_exposed integer;
BEGIN
  SELECT count(*)::integer INTO v_exposed
  FROM public.customer_catalog_products
  WHERE image_url IS NOT NULL
    AND id IN (
      SELECT id
      FROM public.catalog_import_products
      WHERE image_rights_status = 'original_required'
    );
  IF v_exposed <> 0 THEN
    RAISE EXCEPTION 'A1: anon can see % unlicensed catalogue image URLs', v_exposed;
  END IF;
END;
$anon_test$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $authenticated_test$
DECLARE
  v_exposed integer;
BEGIN
  SELECT count(*)::integer INTO v_exposed
  FROM public.customer_catalog_products
  WHERE image_url IS NOT NULL
    AND id IN (
      SELECT id
      FROM public.catalog_import_products
      WHERE image_rights_status = 'original_required'
    );
  IF v_exposed <> 0 THEN
    RAISE EXCEPTION 'A1: authenticated can see % unlicensed catalogue image URLs', v_exposed;
  END IF;
END;
$authenticated_test$;
RESET ROLE;

ROLLBACK;
