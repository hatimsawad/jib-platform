-- A3 security regression test. Run after applying A3 in a test database.
BEGIN;

DO $test$
DECLARE
  v_legacy oid;
  v_gps_required oid;
BEGIN
  v_legacy := to_regprocedure('public.create_catalog_order(text,text,text,text,jsonb)');
  v_gps_required := to_regprocedure('public.create_catalog_order(text,text,text,text,double precision,double precision,jsonb)');

  IF v_legacy IS NULL THEN
    RAISE EXCEPTION 'A3: expected legacy five-argument RPC was not found; re-check migration history';
  END IF;

  IF has_function_privilege('anon', v_legacy, 'EXECUTE')
     OR has_function_privilege('authenticated', v_legacy, 'EXECUTE') THEN
    RAISE EXCEPTION 'A3: legacy no-GPS catalog order RPC remains executable by a client role';
  END IF;

  IF v_gps_required IS NULL
     OR has_function_privilege('authenticated', v_gps_required, 'EXECUTE')
     OR has_function_privilege('anon', v_gps_required, 'EXECUTE') THEN
    RAISE EXCEPTION 'A3: legacy GPS catalog order RPC must also be read-only to clients';
  END IF;
END;
$test$;

ROLLBACK;
