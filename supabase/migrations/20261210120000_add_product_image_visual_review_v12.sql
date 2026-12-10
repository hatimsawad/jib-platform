-- JIB image matching v1.2: commercial rights AND product-specific visual approval.
-- This migration is committed for isolated bootstrap testing only; do not apply to live Supabase yet.

ALTER TABLE public.catalog_import_products
  ADD COLUMN IF NOT EXISTS image_source_type text,
  ADD COLUMN IF NOT EXISTS image_visual_match_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS image_visual_match_notes text,
  ADD COLUMN IF NOT EXISTS image_visual_characteristics jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS image_visual_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS image_visual_approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS image_source_type text,
  ADD COLUMN IF NOT EXISTS image_visual_match_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS image_visual_match_notes text,
  ADD COLUMN IF NOT EXISTS image_visual_characteristics jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS image_visual_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS image_visual_approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.catalog_import_products
  DROP CONSTRAINT IF EXISTS catalog_import_products_image_visual_match_status_check,
  ADD CONSTRAINT catalog_import_products_image_visual_match_status_check
    CHECK (image_visual_match_status IN ('pending','pass','fail')),
  DROP CONSTRAINT IF EXISTS catalog_import_products_image_source_type_check,
  ADD CONSTRAINT catalog_import_products_image_source_type_check
    CHECK (image_source_type IS NULL OR image_source_type IN ('merchant_supplied','ai_generated','stock','original_photography')),
  DROP CONSTRAINT IF EXISTS catalog_import_products_image_visual_characteristics_check,
  ADD CONSTRAINT catalog_import_products_image_visual_characteristics_check
    CHECK (jsonb_typeof(image_visual_characteristics) = 'array');

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_image_visual_match_status_check,
  ADD CONSTRAINT products_image_visual_match_status_check
    CHECK (image_visual_match_status IN ('pending','pass','fail')),
  DROP CONSTRAINT IF EXISTS products_image_source_type_check,
  ADD CONSTRAINT products_image_source_type_check
    CHECK (image_source_type IS NULL OR image_source_type IN ('merchant_supplied','ai_generated','stock','original_photography')),
  DROP CONSTRAINT IF EXISTS products_image_visual_characteristics_check,
  ADD CONSTRAINT products_image_visual_characteristics_check
    CHECK (jsonb_typeof(image_visual_characteristics) = 'array');

CREATE TABLE IF NOT EXISTS private.product_image_visual_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_table text NOT NULL CHECK (product_table IN ('catalog_import_products','products')),
  product_id uuid NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('merchant_supplied','ai_generated','stock','original_photography')),
  visual_match_notes text NOT NULL CHECK (char_length(btrim(visual_match_notes)) BETWEEN 20 AND 2000),
  visual_characteristics jsonb NOT NULL CHECK (jsonb_typeof(visual_characteristics) = 'array' AND jsonb_array_length(visual_characteristics) BETWEEN 1 AND 30),
  licence_evidence_url text NOT NULL CHECK (licence_evidence_url ~ '^https://[^[:space:]]+$'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_table, product_id)
);

REVOKE ALL ON TABLE private.product_image_visual_reviews FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.reset_product_image_visual_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT'
     OR NEW.image_url IS DISTINCT FROM OLD.image_url
     OR NEW.image_rights_status IS DISTINCT FROM OLD.image_rights_status
     OR NEW.image_rights_evidence IS DISTINCT FROM OLD.image_rights_evidence
     OR NEW.image_rights_verified_at IS DISTINCT FROM OLD.image_rights_verified_at
     OR NEW.image_rights_verified_by IS DISTINCT FROM OLD.image_rights_verified_by THEN
    NEW.image_visual_match_status := 'pending';
    NEW.image_visual_match_notes := NULL;
    NEW.image_visual_characteristics := '[]'::jsonb;
    NEW.image_visual_approved_at := NULL;
    NEW.image_visual_approved_by := NULL;
    NEW.image_source_type := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.reset_product_image_visual_review() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS reset_catalog_import_product_image_visual_review ON public.catalog_import_products;
CREATE TRIGGER reset_catalog_import_product_image_visual_review
BEFORE INSERT OR UPDATE OF image_url, image_rights_status, image_rights_evidence, image_rights_verified_at, image_rights_verified_by ON public.catalog_import_products
FOR EACH ROW EXECUTE FUNCTION private.reset_product_image_visual_review();

DROP TRIGGER IF EXISTS reset_product_image_visual_review ON public.products;
CREATE TRIGGER reset_product_image_visual_review
BEFORE INSERT OR UPDATE OF image_url, image_rights_status, image_rights_evidence, image_rights_verified_at, image_rights_verified_by ON public.products
FOR EACH ROW EXECUTE FUNCTION private.reset_product_image_visual_review();

CREATE OR REPLACE FUNCTION private.guard_product_image_visual_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT coalesce(private.is_admin(), false) THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.image_source_type IS NOT NULL
        OR NEW.image_visual_match_status <> 'pending'
        OR NEW.image_visual_match_notes IS NOT NULL
        OR NEW.image_visual_characteristics <> '[]'::jsonb
        OR NEW.image_visual_approved_at IS NOT NULL
        OR NEW.image_visual_approved_by IS NOT NULL THEN
        RAISE EXCEPTION 'ADMIN_REQUIRED: only a JIB manager can approve visual product matching';
      END IF;
    ELSIF
      NEW.image_source_type IS DISTINCT FROM OLD.image_source_type OR
      NEW.image_visual_match_status IS DISTINCT FROM OLD.image_visual_match_status OR
      NEW.image_visual_match_notes IS DISTINCT FROM OLD.image_visual_match_notes OR
      NEW.image_visual_characteristics IS DISTINCT FROM OLD.image_visual_characteristics OR
      NEW.image_visual_approved_at IS DISTINCT FROM OLD.image_visual_approved_at OR
      NEW.image_visual_approved_by IS DISTINCT FROM OLD.image_visual_approved_by THEN
      RAISE EXCEPTION 'ADMIN_REQUIRED: only a JIB manager can approve visual product matching';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.guard_product_image_visual_review() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_catalog_import_product_image_visual_review ON public.catalog_import_products;
CREATE TRIGGER guard_catalog_import_product_image_visual_review
BEFORE INSERT OR UPDATE ON public.catalog_import_products
FOR EACH ROW EXECUTE FUNCTION private.guard_product_image_visual_review();

DROP TRIGGER IF EXISTS guard_product_image_visual_review ON public.products;
CREATE TRIGGER guard_product_image_visual_review
BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION private.guard_product_image_visual_review();

CREATE OR REPLACE FUNCTION public.admin_approve_catalog_import_product_image(
  p_product_id uuid,
  p_source_type text,
  p_visual_match_notes text,
  p_visual_characteristics jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_product public.catalog_import_products%ROWTYPE;
BEGIN
  IF NOT coalesce(private.is_admin(), false) THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;
  IF p_source_type IS NULL OR p_source_type NOT IN ('merchant_supplied','ai_generated','stock','original_photography') THEN
    RAISE EXCEPTION 'INVALID_IMAGE_SOURCE_TYPE';
  END IF;
  IF p_visual_match_notes IS NULL OR char_length(btrim(p_visual_match_notes)) NOT BETWEEN 20 AND 2000 THEN
    RAISE EXCEPTION 'VISUAL_MATCH_REVIEW_NOTES_REQUIRED';
  END IF;
  IF p_visual_characteristics IS NULL OR jsonb_typeof(p_visual_characteristics) <> 'array'
     OR jsonb_array_length(p_visual_characteristics) NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'VISUAL_MATCH_CHARACTERISTICS_REQUIRED';
  END IF;

  SELECT * INTO v_product
  FROM public.catalog_import_products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_NOT_FOUND'; END IF;
  IF v_product.image_url IS NULL OR v_product.image_url !~ '^https://' THEN
    RAISE EXCEPTION 'HTTPS_IMAGE_REQUIRED';
  END IF;
  IF v_product.image_rights_status NOT IN ('licensed','merchant_supplied')
     OR v_product.image_rights_evidence IS NULL
     OR v_product.image_rights_verified_at IS NULL
     OR v_product.image_rights_verified_by IS NULL THEN
    RAISE EXCEPTION 'IMAGE_RIGHTS_MUST_BE_VERIFIED_FIRST';
  END IF;

  UPDATE public.catalog_import_products
  SET image_source_type = p_source_type,
      image_visual_match_status = 'pass',
      image_visual_match_notes = btrim(p_visual_match_notes),
      image_visual_characteristics = p_visual_characteristics,
      image_visual_approved_at = now(),
      image_visual_approved_by = (SELECT auth.uid())
  WHERE id = p_product_id;

  INSERT INTO private.product_image_visual_reviews(
    product_table, product_id, source_type, visual_match_notes,
    visual_characteristics, licence_evidence_url, reviewed_by
  ) VALUES (
    'catalog_import_products', p_product_id, p_source_type, btrim(p_visual_match_notes),
    p_visual_characteristics, v_product.image_rights_evidence, (SELECT auth.uid())
  )
  ON CONFLICT (product_table, product_id) DO UPDATE SET
    source_type = EXCLUDED.source_type,
    visual_match_notes = EXCLUDED.visual_match_notes,
    visual_characteristics = EXCLUDED.visual_characteristics,
    licence_evidence_url = EXCLUDED.licence_evidence_url,
    reviewed_by = EXCLUDED.reviewed_by,
    reviewed_at = now();

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_approve_catalog_import_product_image(uuid,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_approve_catalog_import_product_image(uuid,text,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_approve_operational_product_image(
  p_product_id uuid,
  p_source_type text,
  p_visual_match_notes text,
  p_visual_characteristics jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_product public.products%ROWTYPE;
BEGIN
  IF NOT coalesce(private.is_admin(), false) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  IF p_source_type IS NULL OR p_source_type NOT IN ('merchant_supplied','ai_generated','stock','original_photography') THEN
    RAISE EXCEPTION 'INVALID_IMAGE_SOURCE_TYPE';
  END IF;
  IF p_visual_match_notes IS NULL OR char_length(btrim(p_visual_match_notes)) NOT BETWEEN 20 AND 2000 THEN
    RAISE EXCEPTION 'VISUAL_MATCH_REVIEW_NOTES_REQUIRED';
  END IF;
  IF p_visual_characteristics IS NULL OR jsonb_typeof(p_visual_characteristics) <> 'array'
     OR jsonb_array_length(p_visual_characteristics) NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'VISUAL_MATCH_CHARACTERISTICS_REQUIRED';
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_NOT_FOUND'; END IF;
  IF v_product.image_url IS NULL OR v_product.image_url !~ '^https://' THEN RAISE EXCEPTION 'HTTPS_IMAGE_REQUIRED'; END IF;
  IF v_product.image_rights_status NOT IN ('licensed','merchant_supplied')
     OR v_product.image_rights_evidence IS NULL
     OR v_product.image_rights_verified_at IS NULL
     OR v_product.image_rights_verified_by IS NULL THEN
    RAISE EXCEPTION 'IMAGE_RIGHTS_MUST_BE_VERIFIED_FIRST';
  END IF;

  UPDATE public.products
  SET image_source_type = p_source_type,
      image_visual_match_status = 'pass',
      image_visual_match_notes = btrim(p_visual_match_notes),
      image_visual_characteristics = p_visual_characteristics,
      image_visual_approved_at = now(),
      image_visual_approved_by = (SELECT auth.uid())
  WHERE id = p_product_id;

  INSERT INTO private.product_image_visual_reviews(
    product_table, product_id, source_type, visual_match_notes,
    visual_characteristics, licence_evidence_url, reviewed_by
  ) VALUES (
    'products', p_product_id, p_source_type, btrim(p_visual_match_notes),
    p_visual_characteristics, v_product.image_rights_evidence, (SELECT auth.uid())
  )
  ON CONFLICT (product_table, product_id) DO UPDATE SET
    source_type = EXCLUDED.source_type,
    visual_match_notes = EXCLUDED.visual_match_notes,
    visual_characteristics = EXCLUDED.visual_characteristics,
    licence_evidence_url = EXCLUDED.licence_evidence_url,
    reviewed_by = EXCLUDED.reviewed_by,
    reviewed_at = now();

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_approve_operational_product_image(uuid,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_approve_operational_product_image(uuid,text,text,jsonb) TO authenticated;

CREATE OR REPLACE VIEW public.customer_catalog_products
WITH (security_invoker = true)
AS
SELECT
  p.id,
  p.import_store_id,
  p.product_name,
  p.category,
  prices.observed_price_mad::numeric(10,2) AS observed_price_mad,
  prices.jib_price_mad::numeric(10,2) AS jib_price_mad,
  p.price_source_status,
  CASE
    WHEN p.image_rights_status = ANY (ARRAY['licensed'::text,'merchant_supplied'::text])
      AND p.image_rights_evidence IS NOT NULL
      AND p.image_rights_verified_at IS NOT NULL
      AND p.image_rights_verified_by IS NOT NULL
      AND p.image_visual_match_status = 'pass'
      AND p.image_source_type IS NOT NULL
      AND p.image_visual_approved_at IS NOT NULL
      AND p.image_visual_approved_by IS NOT NULL
    THEN p.image_url
    ELSE NULL::text
  END AS image_url,
  p.image_source_type,
  p.image_visual_match_status
FROM public.catalog_import_products p
JOIN public.catalog_import_stores s ON s.id = p.import_store_id
CROSS JOIN LATERAL private.customer_catalog_product_prices(p.id) prices
WHERE p.approval_status = 'approved_for_import'
  AND s.approval_status = 'approved_for_import';

CREATE OR REPLACE VIEW public.customer_store_products
WITH (security_barrier = true)
AS
SELECT
  p.id,
  p.store_id,
  p.name,
  p.description,
  p.category,
  p.price_mad,
  CASE
    WHEN p.image_rights_status IN ('merchant_supplied','licensed')
      AND p.image_rights_evidence IS NOT NULL
      AND p.image_rights_verified_at IS NOT NULL
      AND p.image_rights_verified_by IS NOT NULL
      AND p.image_visual_match_status = 'pass'
      AND p.image_source_type IS NOT NULL
      AND p.image_visual_approved_at IS NOT NULL
      AND p.image_visual_approved_by IS NOT NULL
    THEN p.image_url
    ELSE NULL::text
  END AS image_url,
  p.status,
  p.is_available,
  p.created_at,
  p.updated_at,
  p.image_source_type,
  p.image_visual_match_status
FROM public.products p
JOIN public.stores s ON s.id = p.store_id
WHERE p.status = 'approved'
  AND p.is_available = true
  AND s.status = 'approved';

REVOKE ALL ON public.customer_catalog_products FROM PUBLIC;
GRANT SELECT ON public.customer_catalog_products TO anon, authenticated;
REVOKE ALL ON public.customer_store_products FROM PUBLIC;
GRANT SELECT ON public.customer_store_products TO anon, authenticated;
