-- A1: Never expose imported product image URLs without verified reuse rights.
-- This changes only the customer-facing projection. It does not delete or rewrite source URLs.
CREATE OR REPLACE FUNCTION private.customer_catalog_products()
RETURNS TABLE(
  id uuid,
  import_store_id uuid,
  product_name text,
  category text,
  observed_price_mad numeric,
  jib_price_mad numeric,
  price_source_status text,
  image_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    p.id,
    p.import_store_id,
    p.product_name,
    p.category,
    prices.observed_price_mad,
    prices.jib_price_mad,
    p.price_source_status,
    CASE
      WHEN p.image_rights_status IN ('licensed', 'merchant_supplied')
       AND p.image_rights_evidence ~ '^https://[^[:space:]]+$'
       AND p.image_rights_verified_at IS NOT NULL
       AND p.image_rights_verified_by IS NOT NULL
       AND p.image_url ~ '^https://[^[:space:]]+$'
      THEN p.image_url
      ELSE NULL::text
    END AS image_url
  FROM public.catalog_import_products AS p
  JOIN public.catalog_import_stores AS s
    ON s.id = p.import_store_id
  CROSS JOIN LATERAL private.customer_catalog_product_prices(p.id) AS prices
  WHERE p.approval_status = 'approved_for_import'
    AND s.approval_status = 'approved_for_import';
$function$;

COMMENT ON FUNCTION private.customer_catalog_products() IS
  'Customer-safe catalogue projection. Image URLs are returned only for licensed or merchant-supplied images with HTTPS evidence and verified actor/timestamp.';
