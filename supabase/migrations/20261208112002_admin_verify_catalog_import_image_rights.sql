-- Add a separate, manager-only verification path for imported catalogue images.
-- A public product page or image URL is not image reuse permission.
CREATE OR REPLACE FUNCTION public.admin_verify_catalog_import_image_rights(
  p_product_ids uuid[],
  p_evidence_url text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_expected integer;
  v_unique integer;
  v_matches integer;
  v_updated integer;
BEGIN
  IF NOT coalesce(private.is_admin(), false) THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  IF p_product_ids IS NULL OR cardinality(p_product_ids) = 0 THEN
    RAISE EXCEPTION 'PRODUCT_IDS_REQUIRED';
  END IF;

  IF cardinality(p_product_ids) > 100 THEN
    RAISE EXCEPTION 'IMAGE_RIGHTS_BATCH_LIMIT_EXCEEDED';
  END IF;

  SELECT count(DISTINCT product_id)::integer
  INTO v_unique
  FROM unnest(p_product_ids) AS ids(product_id);

  v_expected := cardinality(p_product_ids);
  IF v_unique <> v_expected THEN
    RAISE EXCEPTION 'DUPLICATE_PRODUCT_IDS';
  END IF;

  IF p_evidence_url IS NULL
     OR p_evidence_url !~ '^https://[^[:space:]]+$'
     OR substring(p_evidence_url FROM '^https://([^/:?#]+)') IS NULL THEN
    RAISE EXCEPTION 'HTTPS_IMAGE_RIGHTS_EVIDENCE_REQUIRED';
  END IF;

  SELECT count(*)::integer
  INTO v_matches
  FROM public.catalog_import_products p
  WHERE p.id = ANY(p_product_ids)
    AND p.image_url ~ '^https://[^[:space:]]+$';

  IF v_matches <> v_expected THEN
    RAISE EXCEPTION 'ALL_PRODUCTS_MUST_HAVE_HTTPS_IMAGE_URLS';
  END IF;

  UPDATE public.catalog_import_products p
  SET image_rights_status = 'licensed',
      image_rights_evidence = p_evidence_url,
      image_rights_verified_at = now(),
      image_rights_verified_by = (select auth.uid())
  WHERE p.id = ANY(p_product_ids);

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> v_expected THEN
    RAISE EXCEPTION 'IMAGE_RIGHTS_VERIFICATION_COUNT_MISMATCH';
  END IF;

  RETURN v_updated;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_verify_catalog_import_image_rights(uuid[], text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_verify_catalog_import_image_rights(uuid[], text)
  TO authenticated;
