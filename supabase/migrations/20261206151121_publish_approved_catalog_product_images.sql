
CREATE OR REPLACE VIEW public.customer_catalog_products AS
SELECT
  p.id,
  p.import_store_id,
  p.product_name,
  p.category,
  p.observed_price_mad,
  p.jib_price_mad,
  p.price_source_status,
  CASE
    WHEN p.image_rights_status IN ('licensed','merchant_supplied')
      AND p.image_url ~ '^https?://'
    THEN p.image_url
    ELSE NULL
  END AS image_url
FROM public.catalog_import_products p
JOIN public.catalog_import_stores s ON s.id=p.import_store_id
WHERE p.approval_status='approved_for_import'
  AND s.approval_status='approved_for_import';

GRANT SELECT ON public.customer_catalog_products TO anon,authenticated;
