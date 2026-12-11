-- Make customer catalog views honor the caller's privileges and underlying RLS policies.
-- Expose only the columns required by the public views; keep evidence/source internals private.
ALTER VIEW public.customer_catalog_stores
  SET (security_invoker = true);

ALTER VIEW public.customer_catalog_products
  SET (security_invoker = true);

GRANT SELECT (
  id, external_key, store_name, category, city, area,
  coverage_status, partnership_status, approval_status
) ON public.catalog_import_stores TO anon;

GRANT SELECT (
  id, import_store_id, product_name, category, observed_price_mad,
  jib_price_mad, price_source_status, image_url,
  image_rights_status, approval_status
) ON public.catalog_import_products TO anon;

GRANT SELECT ON public.customer_catalog_stores TO anon;
GRANT SELECT ON public.customer_catalog_products TO anon;
