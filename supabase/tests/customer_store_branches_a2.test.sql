-- A2 security regression test. Run after applying A2 in a test database.
BEGIN;

DO $test$
DECLARE
  v_options text[];
BEGIN
  IF to_regclass('public.customer_store_branches') IS NULL THEN
    RAISE EXCEPTION 'A2: customer_store_branches view is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public'
      AND table_name='customer_store_branches'
      AND column_name IN ('address','latitude','longitude')
  ) THEN
    RAISE EXCEPTION 'A2: customer branch view still exposes private address or precise coordinates';
  END IF;

  SELECT reloptions INTO v_options
  FROM pg_class WHERE oid='public.customer_store_branches'::regclass;

  IF NOT (coalesce(v_options, ARRAY[]::text[]) @> ARRAY['security_invoker=true','security_barrier=true']) THEN
    RAISE EXCEPTION 'A2: customer branch view must be SECURITY INVOKER and SECURITY BARRIER';
  END IF;

  IF NOT has_table_privilege('anon','public.customer_store_branches','SELECT')
     OR NOT has_table_privilege('authenticated','public.customer_store_branches','SELECT') THEN
    RAISE EXCEPTION 'A2: customer branch view must be readable by anon and authenticated customers';
  END IF;

  IF has_column_privilege('anon','public.store_branches','address','SELECT')
     OR has_column_privilege('anon','public.store_branches','latitude','SELECT')
     OR has_column_privilege('anon','public.store_branches','longitude','SELECT') THEN
    RAISE EXCEPTION 'A2: anon gained direct access to sensitive branch columns';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='public.store_branches'::regclass AND relrowsecurity)
     OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='public.stores'::regclass AND relrowsecurity) THEN
    RAISE EXCEPTION 'A2: underlying store and branch tables must retain RLS';
  END IF;
END;
$test$;

SET LOCAL ROLE anon;
DO $anon_test$
BEGIN
  PERFORM 1 FROM public.customer_store_branches LIMIT 1;
END;
$anon_test$;
RESET ROLE;

ROLLBACK;
