-- Expose only owner-approved import catalog records to customer clients.
-- Views use SECURITY INVOKER so base-table RLS remains effective.

CREATE POLICY catalog_import_stores_customer_catalog_read
ON public.catalog_import_stores
FOR SELECT
TO anon, authenticated
USING (
  approval_status = 'approved_for_import'
  AND partnership_status = 'authorized'
);

CREATE POLICY catalog_import_products_customer_catalog_read
ON public.catalog_import_products
FOR SELECT
TO anon, authenticated
USING (
  approval_status = 'approved_for_import'
  AND EXISTS (
    SELECT 1
    FROM public.catalog_import_stores AS s
    WHERE s.id = catalog_import_products.import_store_id
      AND s.approval_status = 'approved_for_import'
      AND s.partnership_status = 'authorized'
  )
);

GRANT SELECT (
  id, store_name, category, city, area,
  coverage_status, approval_status, partnership_status
) ON public.catalog_import_stores TO anon;

GRANT SELECT (
  id, import_store_id, product_name, category,
  observed_price_mad, jib_price_mad, price_source_status, approval_status
) ON public.catalog_import_products TO anon;

CREATE INDEX IF NOT EXISTS catalog_import_products_import_store_id_idx
ON public.catalog_import_products (import_store_id);

CREATE OR REPLACE VIEW public.customer_catalog_stores
WITH (security_invoker = true, security_barrier = true)
AS
SELECT
  s.id,
  s.store_name,
  s.category,
  s.city,
  s.area,
  s.coverage_status
FROM public.catalog_import_stores AS s
WHERE s.approval_status = 'approved_for_import'
  AND s.partnership_status = 'authorized';

CREATE OR REPLACE VIEW public.customer_catalog_products
WITH (security_invoker = true, security_barrier = true)
AS
SELECT
  p.id,
  p.import_store_id,
  p.product_name,
  p.category,
  p.observed_price_mad,
  p.jib_price_mad,
  p.price_source_status
FROM public.catalog_import_products AS p
JOIN public.catalog_import_stores AS s
  ON s.id = p.import_store_id
WHERE p.approval_status = 'approved_for_import'
  AND s.approval_status = 'approved_for_import'
  AND s.partnership_status = 'authorized';

REVOKE ALL ON public.customer_catalog_stores FROM PUBLIC;
REVOKE ALL ON public.customer_catalog_products FROM PUBLIC;
GRANT SELECT ON public.customer_catalog_stores TO anon, authenticated;
GRANT SELECT ON public.customer_catalog_products TO anon, authenticated;

COMMENT ON VIEW public.customer_catalog_stores IS
'Customer-visible directory of JIB owner-authorized, approved import catalog records. It does not represent live delivery branch availability.';
COMMENT ON VIEW public.customer_catalog_products IS
'Customer-visible approved import product records. Public listing prices are references unless price_source_status is merchant_confirmed; import records are not checkout inventory.';
