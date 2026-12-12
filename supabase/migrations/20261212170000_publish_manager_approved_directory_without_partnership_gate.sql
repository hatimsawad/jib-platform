-- Public brand-directory visibility follows JIB Manager approval, not commercial partnership.
-- A listing may be shown as a directory entry without implying an authorized partnership
-- or an operational branch. Ordering remains gated by separately approved branch/product data.

BEGIN;

DROP POLICY IF EXISTS catalog_import_stores_anon_read ON public.catalog_import_stores;
CREATE POLICY catalog_import_stores_anon_read
ON public.catalog_import_stores
FOR SELECT TO anon
USING (approval_status = 'approved_for_import');

DROP POLICY IF EXISTS catalog_import_stores_authenticated_read ON public.catalog_import_stores;
CREATE POLICY catalog_import_stores_authenticated_read
ON public.catalog_import_stores
FOR SELECT TO authenticated
USING (
  (SELECT private.is_admin())
  OR approval_status = 'approved_for_import'
);

CREATE OR REPLACE VIEW public.customer_catalog_stores
WITH (security_invoker = true, security_barrier = true)
AS
SELECT
  s.id,
  s.store_name,
  s.category,
  s.city,
  s.area,
  s.coverage_status,
  CASE WHEN s.external_key LIKE 'branch:%' THEN 'branch_listing' ELSE 'brand_listing' END AS listing_type,
  s.partnership_status
FROM public.catalog_import_stores AS s
WHERE s.approval_status = 'approved_for_import';

REVOKE ALL ON public.customer_catalog_stores FROM PUBLIC;
GRANT SELECT ON public.customer_catalog_stores TO anon, authenticated;

COMMENT ON VIEW public.customer_catalog_stores IS
  'JIB Manager-approved public directory. Listing approval is separate from partnership authorization and operational orderability.';

COMMIT;
