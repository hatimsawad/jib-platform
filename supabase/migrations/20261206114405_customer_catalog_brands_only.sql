DROP VIEW public.customer_catalog_stores;
CREATE VIEW public.customer_catalog_stores
WITH (security_invoker = true, security_barrier = true)
AS
SELECT
  s.id,
  s.store_name,
  s.category
FROM public.catalog_import_stores AS s
WHERE s.approval_status = 'approved_for_import'
  AND s.partnership_status = 'authorized';

GRANT SELECT ON public.customer_catalog_stores TO anon, authenticated;