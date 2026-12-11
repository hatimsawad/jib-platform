-- A1 security regression test.
-- Run after applying the A1 migration in a disposable/test database.
BEGIN;

DO $test$
DECLARE
  v_definition text;
  v_function oid;
  v_exposed integer;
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

  SELECT count(*)::integer INTO v_exposed
  FROM public.customer_catalog_products AS c
  JOIN public.catalog_import_products AS p ON p.id = c.id
  WHERE c.image_url IS NOT NULL
    AND NOT (
      p.image_rights_status IN ('licensed', 'merchant_supplied')
      AND p.image_rights_evidence ~ '^https://[^[:space:]]+$'
      AND p.image_rights_verified_at IS NOT NULL
      AND p.image_rights_verified_by IS NOT NULL
      AND p.image_url ~ '^https://[^[:space:]]+$'
    );

  IF v_exposed <> 0 THEN
    RAISE EXCEPTION 'A1: customer projection exposes % image URLs without verified reuse rights', v_exposed;
  END IF;
END;
$test$;

-- Confirm both client roles can read the customer-facing projection.
-- The rights assertion above runs with the test owner so it can inspect source metadata.
SET LOCAL ROLE anon;
DO $anon_test$
BEGIN
  PERFORM 1 FROM public.customer_catalog_products LIMIT 1;
END;
$anon_test$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $authenticated_test$
BEGIN
  PERFORM 1 FROM public.customer_catalog_products LIMIT 1;
END;
$authenticated_test$;
RESET ROLE;

ROLLBACK;
