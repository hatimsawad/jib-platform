-- Verify that Manager-approved directory entries are public regardless of partnership status,
-- while pending entries remain hidden. All fixtures are rolled back.
BEGIN;

INSERT INTO public.catalog_import_batches (
  id, source_app, city_scope, source_url, completeness, notes
) VALUES (
  '71000000-0000-4000-8000-000000000001',
  'glovo',
  'Rabat test only',
  'https://example.invalid/jib-directory-visibility-test',
  'store_list',
  'TEST ONLY — rolled back by catalog_directory_visibility.test.sql'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.catalog_import_stores (
  id, batch_id, external_key, store_name, category, city, source_url,
  coverage_status, partnership_status, approval_status
) VALUES
  ('72000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000001','test:approved-unverified','TEST ONLY Approved Directory Brand','restaurant','Rabat','https://example.invalid/approved-unverified','brand_list_only','unverified','approved_for_import'),
  ('72000000-0000-4000-8000-000000000002','71000000-0000-4000-8000-000000000001','test:approved-authorized','TEST ONLY Authorized Brand','restaurant','Rabat','https://example.invalid/approved-authorized','verified_listing','authorized','approved_for_import'),
  ('72000000-0000-4000-8000-000000000003','71000000-0000-4000-8000-000000000001','test:pending','TEST ONLY Pending Brand','restaurant','Rabat','https://example.invalid/pending','unverified','authorized','pending')
ON CONFLICT (id) DO UPDATE SET
  approval_status = EXCLUDED.approval_status,
  partnership_status = EXCLUDED.partnership_status;

SET LOCAL ROLE anon;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.customer_catalog_directory
    WHERE id = '72000000-0000-4000-8000-000000000001'
      AND partnership_status = 'unverified'
  ) THEN
    RAISE EXCEPTION 'Approved directory listing with unverified partnership must be visible to customers.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.customer_catalog_directory
    WHERE id = '72000000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'Approved authorized directory listing must remain visible.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.customer_catalog_directory
    WHERE id = '72000000-0000-4000-8000-000000000003'
  ) THEN
    RAISE EXCEPTION 'Pending directory listing must remain hidden from customers.';
  END IF;
END;
$$;
RESET ROLE;

ROLLBACK;
