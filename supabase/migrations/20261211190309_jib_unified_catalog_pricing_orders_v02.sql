-- JIB unified catalogue, versioned delivery pricing and immutable order snapshots v0.2
-- Generated with: supabase migration new jib_unified_catalog_pricing_orders_v02
-- Tested only on Supabase Native Local. Never apply to hosted Production without approval.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Canonical brands, products and store/branch relationships
-- ---------------------------------------------------------------------------

CREATE TABLE public.brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  slug text NOT NULL CHECK (slug = lower(slug) AND slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  code text NOT NULL CHECK (code = upper(code) AND code ~ '^[A-Z0-9_-]+$'),
  category text,
  logo_url text,
  status text NOT NULL DEFAULT 'hidden' CHECK (status IN ('hidden','approved','suspended','archived')),
  markup_enabled boolean NOT NULL DEFAULT false,
  markup_dh numeric(10,2) NOT NULL DEFAULT 0 CHECK (markup_dh >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brands_slug_uq UNIQUE (slug),
  CONSTRAINT brands_code_uq UNIQUE (code)
);

CREATE TABLE public.brand_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 180),
  slug text NOT NULL CHECK (slug = lower(slug) AND slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  code text NOT NULL CHECK (code = upper(code) AND code ~ '^[A-Z0-9_-]+$'),
  category text,
  description text,
  status text NOT NULL DEFAULT 'hidden' CHECK (status IN ('hidden','approved','suspended','archived')),
  markup_enabled boolean NOT NULL DEFAULT false,
  markup_dh numeric(10,2) NOT NULL DEFAULT 0 CHECK (markup_dh >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brand_products_brand_slug_uq UNIQUE (brand_id, slug),
  CONSTRAINT brand_products_brand_code_uq UNIQUE (brand_id, code),
  CONSTRAINT brand_products_id_brand_uq UNIQUE (id, brand_id)
);

ALTER TABLE public.stores
  ADD COLUMN brand_id uuid,
  ADD COLUMN slug text,
  ADD COLUMN code text;

ALTER TABLE public.products
  ADD COLUMN brand_product_id uuid,
  ADD COLUMN slug text,
  ADD COLUMN code text,
  ADD COLUMN markup_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN markup_dh numeric(10,2) NOT NULL DEFAULT 0;

-- Guard standalone constraints so the constraint block itself is replay-safe.
DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.products'::regclass
      AND conname='products_markup_dh_nonnegative'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_markup_dh_nonnegative CHECK (markup_dh >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.stores'::regclass
      AND conname='stores_brand_id_fkey'
  ) THEN
    ALTER TABLE public.stores
      ADD CONSTRAINT stores_brand_id_fkey
      FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.products'::regclass
      AND conname='products_brand_product_id_fkey'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_brand_product_id_fkey
      FOREIGN KEY (brand_product_id) REFERENCES public.brand_products(id) ON DELETE RESTRICT;
  END IF;
END;
$constraints$;

-- Composite uniqueness is used by the offer integrity foreign keys.
CREATE UNIQUE INDEX products_id_store_id_uq ON public.products(id, store_id);
CREATE UNIQUE INDEX stores_slug_uq ON public.stores(slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX stores_code_uq ON public.stores(code) WHERE code IS NOT NULL;
CREATE UNIQUE INDEX products_slug_uq ON public.products(slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX products_code_uq ON public.products(code) WHERE code IS NOT NULL;

ALTER TABLE public.store_branches
  ADD COLUMN slug text,
  ADD COLUMN code text;
CREATE UNIQUE INDEX store_branches_slug_uq ON public.store_branches(slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX store_branches_code_uq ON public.store_branches(code) WHERE code IS NOT NULL;

CREATE TABLE public.branch_product_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  brand_id uuid NOT NULL,
  brand_product_id uuid NOT NULL,
  operational_product_id uuid,
  price_mad numeric(10,2),
  price_source_status text NOT NULL DEFAULT 'unverified'
    CHECK (price_source_status IN ('unverified','merchant_confirmed','hidden')),
  is_available boolean NOT NULL DEFAULT false,
  confirmed_at timestamptz,
  confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branch_product_offers_price_check CHECK (price_mad IS NULL OR price_mad > 0),
  CONSTRAINT branch_product_offers_confirmation_check CHECK (
    price_source_status <> 'merchant_confirmed'
    OR (price_mad IS NOT NULL AND confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL)
  ),
  CONSTRAINT branch_product_offers_branch_store_fk
    FOREIGN KEY (branch_id, store_id) REFERENCES public.store_branches(id, store_id) ON DELETE RESTRICT,
  CONSTRAINT branch_product_offers_brand_product_fk
    FOREIGN KEY (brand_product_id, brand_id) REFERENCES public.brand_products(id, brand_id) ON DELETE RESTRICT,
  CONSTRAINT branch_product_offers_operational_product_fk
    FOREIGN KEY (operational_product_id, store_id) REFERENCES public.products(id, store_id) ON DELETE RESTRICT,
  CONSTRAINT branch_product_offers_branch_product_uq UNIQUE (branch_id, brand_product_id)
);

CREATE INDEX branch_product_offers_visible_idx
  ON public.branch_product_offers(branch_id, price_source_status, is_available);

CREATE OR REPLACE FUNCTION private.validate_branch_product_offer_relationship()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_store_brand_id uuid;
  v_branch_store_id uuid;
  v_product_brand_product_id uuid;
BEGIN
  SELECT b.store_id, s.brand_id
    INTO v_branch_store_id, v_store_brand_id
  FROM public.store_branches b
  JOIN public.stores s ON s.id = b.store_id
  WHERE b.id = NEW.branch_id
  FOR SHARE OF b, s;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OFFER_BRANCH_NOT_FOUND';
  END IF;

  IF v_branch_store_id <> NEW.store_id THEN
    RAISE EXCEPTION 'OFFER_BRANCH_STORE_MISMATCH';
  END IF;

  IF v_store_brand_id IS NULL OR v_store_brand_id <> NEW.brand_id THEN
    RAISE EXCEPTION 'OFFER_STORE_BRAND_MISMATCH';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.brand_products bp
    WHERE bp.id = NEW.brand_product_id AND bp.brand_id = NEW.brand_id
  ) THEN
    RAISE EXCEPTION 'OFFER_BRAND_PRODUCT_MISMATCH';
  END IF;

  IF NEW.operational_product_id IS NOT NULL THEN
    SELECT p.brand_product_id INTO v_product_brand_product_id
    FROM public.products p
    WHERE p.id = NEW.operational_product_id AND p.store_id = NEW.store_id
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'OFFER_OPERATIONAL_PRODUCT_STORE_MISMATCH';
    END IF;

    IF v_product_brand_product_id IS NOT NULL
       AND v_product_brand_product_id <> NEW.brand_product_id THEN
      RAISE EXCEPTION 'OFFER_OPERATIONAL_PRODUCT_BRAND_PRODUCT_MISMATCH';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.validate_branch_product_offer_relationship()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER branch_product_offers_relationship_guard
BEFORE INSERT OR UPDATE ON public.branch_product_offers
FOR EACH ROW EXECUTE FUNCTION private.validate_branch_product_offer_relationship();

-- ---------------------------------------------------------------------------
-- 2. Featured offers, manager-controlled and time-bounded
-- ---------------------------------------------------------------------------

CREATE TABLE public.featured_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id uuid REFERENCES public.brands(id) ON DELETE RESTRICT,
  brand_product_id uuid REFERENCES public.brand_products(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','archived')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT featured_offer_one_target CHECK (
    (brand_id IS NOT NULL AND brand_product_id IS NULL)
    OR (brand_id IS NULL AND brand_product_id IS NOT NULL)
  ),
  CONSTRAINT featured_offer_valid_window CHECK (ends_at > starts_at)
);
CREATE INDEX featured_offers_active_window_idx
  ON public.featured_offers(status, starts_at, ends_at, sort_order);

-- ---------------------------------------------------------------------------
-- 3. Versioned customer/courier delivery tariffs and audit history
-- ---------------------------------------------------------------------------

CREATE TABLE public.delivery_pricing_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_name text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','superseded')),
  effective_from timestamptz NOT NULL,
  effective_to timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT delivery_pricing_version_window CHECK (effective_to IS NULL OR effective_to > effective_from)
);

CREATE UNIQUE INDEX delivery_pricing_one_active_version_uq
  ON public.delivery_pricing_versions(status)
  WHERE status = 'active';

CREATE TABLE public.delivery_pricing_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES public.delivery_pricing_versions(id) ON DELETE RESTRICT,
  tier_code text NOT NULL,
  tier_name text NOT NULL,
  min_distance_km numeric(8,2) NOT NULL CHECK (min_distance_km >= 0),
  max_distance_km numeric(8,2),
  min_exclusive boolean NOT NULL DEFAULT false,
  customer_fee_mad numeric(10,2) NOT NULL CHECK (customer_fee_mad >= 0),
  courier_fee_mad numeric(10,2) NOT NULL CHECK (courier_fee_mad >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT delivery_pricing_tier_range CHECK (max_distance_km IS NULL OR max_distance_km > min_distance_km),
  CONSTRAINT delivery_pricing_tier_version_code_uq UNIQUE (version_id, tier_code)
);
CREATE INDEX delivery_pricing_tiers_version_distance_idx
  ON public.delivery_pricing_tiers(version_id, min_distance_km, max_distance_km);

CREATE TABLE private.delivery_pricing_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version_id uuid NOT NULL,
  tier_id uuid,
  actor_id uuid,
  action text NOT NULL CHECK (action IN ('insert','update','delete','publish','supersede')),
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.delivery_pricing_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.delivery_pricing_audit FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE private.delivery_pricing_audit_id_seq FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.capture_delivery_pricing_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_before jsonb;
  v_after jsonb;
  v_version_id uuid;
  v_tier_id uuid;
  v_action text := lower(TG_OP);
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_after := to_jsonb(NEW);
    v_version_id := CASE WHEN TG_TABLE_NAME='delivery_pricing_tiers' THEN (v_after->>'version_id')::uuid ELSE (v_after->>'id')::uuid END;
    v_tier_id := CASE WHEN TG_TABLE_NAME = 'delivery_pricing_tiers' THEN (v_after->>'id')::uuid ELSE NULL END;
  ELSIF TG_OP = 'UPDATE' THEN
    v_before := to_jsonb(OLD);
    v_after := to_jsonb(NEW);
    v_version_id := CASE WHEN TG_TABLE_NAME='delivery_pricing_tiers' THEN (v_after->>'version_id')::uuid ELSE (v_after->>'id')::uuid END;
    v_tier_id := CASE WHEN TG_TABLE_NAME = 'delivery_pricing_tiers' THEN (v_after->>'id')::uuid ELSE NULL END;
  ELSE
    v_before := to_jsonb(OLD);
    v_version_id := CASE WHEN TG_TABLE_NAME='delivery_pricing_tiers' THEN (v_before->>'version_id')::uuid ELSE (v_before->>'id')::uuid END;
    v_tier_id := CASE WHEN TG_TABLE_NAME = 'delivery_pricing_tiers' THEN (v_before->>'id')::uuid ELSE NULL END;
  END IF;

  INSERT INTO private.delivery_pricing_audit(
    version_id, tier_id, actor_id, action, before_state, after_state
  )
  VALUES (
    v_version_id, v_tier_id, (select auth.uid()), v_action,
    CASE WHEN v_before IS NULL THEN NULL ELSE jsonb_strip_nulls(v_before - 'created_by') END,
    CASE WHEN v_after IS NULL THEN NULL ELSE jsonb_strip_nulls(v_after - 'created_by') END
  );

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION private.capture_delivery_pricing_audit()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER delivery_pricing_versions_audit
AFTER INSERT OR UPDATE OR DELETE ON public.delivery_pricing_versions
FOR EACH ROW EXECUTE FUNCTION private.capture_delivery_pricing_audit();

CREATE TRIGGER delivery_pricing_tiers_audit
AFTER INSERT OR UPDATE OR DELETE ON public.delivery_pricing_tiers
FOR EACH ROW EXECUTE FUNCTION private.capture_delivery_pricing_audit();

-- Immutable baseline tariff version, effective immediately. It does not enable delivery checkout.
INSERT INTO public.delivery_pricing_versions(id, version_name, status, effective_from)
VALUES ('60000000-0000-4000-8000-000000000001', 'JIB BASELINE 2026-12-11', 'active', now());

INSERT INTO public.delivery_pricing_tiers(
  version_id, tier_code, tier_name, min_distance_km, max_distance_km, min_exclusive,
  customer_fee_mad, courier_fee_mad
)
VALUES
  ('60000000-0000-4000-8000-000000000001','D1','حتى 5 كم',0,5,false,12,10),
  ('60000000-0000-4000-8000-000000000001','D2','أكثر من 5 إلى 13 كم',5,13,true,22,20),
  ('60000000-0000-4000-8000-000000000001','D3','أكثر من 13 إلى 20 كم',13,20,true,30,25),
  ('60000000-0000-4000-8000-000000000001','D4','أكثر من 20 كم',20,NULL,true,50,25);

CREATE OR REPLACE FUNCTION private.delivery_pricing_for_distance(p_distance_km numeric)
RETURNS TABLE(pricing_version_id uuid, customer_fee_mad numeric, courier_fee_mad numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_matches integer;
BEGIN
  IF p_distance_km IS NULL OR p_distance_km < 0 THEN
    RAISE EXCEPTION 'INVALID_DISTANCE';
  END IF;

  SELECT count(*)::integer INTO v_matches
  FROM public.delivery_pricing_versions v
  JOIN public.delivery_pricing_tiers t ON t.version_id = v.id
  WHERE v.status = 'active'
    AND v.effective_from <= now()
    AND (v.effective_to IS NULL OR v.effective_to > now())
    AND (p_distance_km > t.min_distance_km OR (p_distance_km = t.min_distance_km AND NOT t.min_exclusive))
    AND (t.max_distance_km IS NULL OR p_distance_km <= t.max_distance_km);

  IF v_matches <> 1 THEN
    RAISE EXCEPTION 'DELIVERY_PRICING_TIER_NOT_UNIQUE';
  END IF;

  RETURN QUERY
  SELECT v.id, t.customer_fee_mad, t.courier_fee_mad
  FROM public.delivery_pricing_versions v
  JOIN public.delivery_pricing_tiers t ON t.version_id = v.id
  WHERE v.status = 'active'
    AND v.effective_from <= now()
    AND (v.effective_to IS NULL OR v.effective_to > now())
    AND (p_distance_km > t.min_distance_km OR (p_distance_km = t.min_distance_km AND NOT t.min_exclusive))
    AND (t.max_distance_km IS NULL OR p_distance_km <= t.max_distance_km);
END;
$function$;

REVOKE ALL ON FUNCTION private.delivery_pricing_for_distance(numeric)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.customer_delivery_fee_for_distance(p_distance_km numeric)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
DECLARE v_fee numeric(10,2);
BEGIN
  SELECT customer_fee_mad INTO v_fee
  FROM private.delivery_pricing_for_distance(p_distance_km);
  IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_PRICING_NOT_CONFIGURED'; END IF;
  RETURN v_fee;
END;
$function$;

CREATE OR REPLACE FUNCTION private.courier_fee_for_distance(p_distance_km numeric)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
DECLARE v_fee numeric(10,2);
BEGIN
  SELECT courier_fee_mad INTO v_fee
  FROM private.delivery_pricing_for_distance(p_distance_km);
  IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_PRICING_NOT_CONFIGURED'; END IF;
  RETURN v_fee;
END;
$function$;

REVOKE ALL ON FUNCTION private.customer_delivery_fee_for_distance(numeric)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.courier_fee_for_distance(numeric)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.resolve_product_markup(
  p_product_id uuid,
  p_brand_id uuid
)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_product public.products%rowtype;
  v_brand_product public.brand_products%rowtype;
  v_brand public.brands%rowtype;
BEGIN
  SELECT * INTO v_product FROM public.products WHERE id=p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'MARKUP_PRODUCT_NOT_FOUND'; END IF;

  IF v_product.markup_enabled THEN
    RETURN v_product.markup_dh;
  END IF;

  IF v_product.brand_product_id IS NOT NULL THEN
    SELECT * INTO v_brand_product
    FROM public.brand_products
    WHERE id=v_product.brand_product_id AND brand_id=p_brand_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'MARKUP_BRAND_PRODUCT_MISMATCH'; END IF;
    IF v_brand_product.markup_enabled THEN
      RETURN v_brand_product.markup_dh;
    END IF;
  END IF;

  IF p_brand_id IS NOT NULL THEN
    SELECT * INTO v_brand FROM public.brands WHERE id=p_brand_id;
    IF FOUND AND v_brand.markup_enabled THEN
      RETURN v_brand.markup_dh;
    END IF;
  END IF;

  RETURN 0;
END;
$function$;

REVOKE ALL ON FUNCTION private.resolve_product_markup(uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Order-level and item-level immutable snapshots
-- ---------------------------------------------------------------------------

ALTER TABLE public.orders
  ADD COLUMN brand_id uuid REFERENCES public.brands(id) ON DELETE RESTRICT,
  ADD COLUMN pricing_version_id uuid REFERENCES public.delivery_pricing_versions(id) ON DELETE RESTRICT,
  ADD COLUMN distance_method text NOT NULL DEFAULT 'haversine_straight_line'
    CHECK (distance_method IN ('haversine_straight_line')),
  ADD COLUMN markup_total_mad numeric(10,2) NOT NULL DEFAULT 0
    CHECK (markup_total_mad >= 0);

ALTER TABLE public.order_items
  ADD COLUMN brand_product_id uuid REFERENCES public.brand_products(id) ON DELETE RESTRICT,
  ADD COLUMN product_name_snapshot text NOT NULL DEFAULT '',
  ADD COLUMN unit_price_snapshot numeric(10,2) NOT NULL DEFAULT 0 CHECK (unit_price_snapshot >= 0),
  ADD COLUMN options_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN markup_applied_snapshot numeric(10,2) NOT NULL DEFAULT 0
    CHECK (markup_applied_snapshot >= 0),
  ADD COLUMN price_source_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Preserve historical rows: new snapshot columns are defaults only. No old order values are rewritten.

-- ---------------------------------------------------------------------------
-- 5. Server-side price and markup resolution, immutable snapshots, and pricing version
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_order(
  p_branch_id uuid,
  p_delivery_address text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_expected_delivery_fee numeric,
  p_items jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := (select auth.uid());
  v_customer_phone text;
  v_branch public.store_branches%rowtype;
  v_product public.products%rowtype;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_option_ids uuid[];
  v_selected_count integer;
  v_group record;
  v_subtotal numeric(10,2) := 0;
  v_delivery_fee numeric(10,2);
  v_total numeric(10,2);
  v_distance numeric(8,2);
  v_courier_fee numeric(10,2);
  v_order_id uuid;
  v_customization_total numeric(10,2);
  v_customization_snapshot jsonb;
  v_base_price numeric(10,2);
  v_markup numeric(10,2);
  v_markup_total numeric(10,2) := 0;
  v_final_unit_price numeric(10,2);
  v_pricing_version_id uuid;
  v_brand_id uuid;
  v_brand_markup_enabled boolean := false;
  v_brand_markup numeric(10,2) := 0;
  v_brand_product_markup_enabled boolean := false;
  v_brand_product_markup numeric(10,2) := 0;
  v_offer public.branch_product_offers%rowtype;
  v_price_source_snapshot jsonb;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;

  SELECT nullif(trim(p.phone),'') INTO v_customer_phone
  FROM public.profiles p WHERE p.id = v_user;
  IF v_customer_phone IS NULL OR length(v_customer_phone) < 8
     OR translate(v_customer_phone,'+0123456789 ()-','') <> '' THEN
    RAISE EXCEPTION 'CUSTOMER_PHONE_REQUIRED';
  END IF;

  IF length(trim(coalesce(p_delivery_address,''))) < 8 THEN
    RAISE EXCEPTION 'DELIVERY_ADDRESS_REQUIRED';
  END IF;
  IF p_customer_latitude IS NULL OR p_customer_longitude IS NULL
     OR p_customer_latitude NOT BETWEEN -90 AND 90
     OR p_customer_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'VALID_DELIVERY_LOCATION_REQUIRED';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'INVALID_ORDER_ITEMS';
  END IF;

  SELECT b.* INTO v_branch
  FROM public.store_branches b
  JOIN public.stores s ON s.id = b.store_id
  WHERE b.id = p_branch_id
    AND b.status = 'approved'
    AND public.is_branch_open_now(b.id)
    AND s.status = 'approved'
  FOR SHARE OF b, s;
  IF NOT FOUND THEN RAISE EXCEPTION 'BRANCH_NOT_AVAILABLE'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_settings
    WHERE singleton = true AND delivery_fee_enabled = true
  ) THEN
    RAISE EXCEPTION 'DELIVERY_PRICING_NOT_CONFIGURED';
  END IF;

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);

  SELECT pricing_version_id, customer_fee_mad, courier_fee_mad
    INTO v_pricing_version_id, v_delivery_fee, v_courier_fee
  FROM private.delivery_pricing_for_distance(v_distance);
  IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_PRICING_NOT_CONFIGURED'; END IF;

  IF p_expected_delivery_fee IS NULL OR p_expected_delivery_fee <> v_delivery_fee THEN
    RAISE EXCEPTION 'DELIVERY_FEE_CHANGED';
  END IF;

  SELECT s.brand_id INTO v_brand_id
  FROM public.stores s
  WHERE s.id = v_branch.store_id
  FOR SHARE;

  IF v_brand_id IS NOT NULL THEN
    SELECT b.markup_enabled, b.markup_dh
      INTO v_brand_markup_enabled, v_brand_markup
    FROM public.brands b
    WHERE b.id = v_brand_id AND b.status = 'approved'
    FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'BRAND_NOT_AVAILABLE'; END IF;
  END IF;

  INSERT INTO public.orders(
    customer_id,customer_phone,store_id,branch_id,status,payment_method,payment_status,
    delivery_address,customer_latitude,customer_longitude,estimated_distance_km,
    subtotal_mad,delivery_fee_mad,total_mad,courier_fee_mad,
    brand_id,pricing_version_id,distance_method,markup_total_mad
  ) VALUES (
    v_user,v_customer_phone,v_branch.store_id,v_branch.id,'placed','cash_on_delivery','pending',
    trim(p_delivery_address),p_customer_latitude,p_customer_longitude,v_distance,
    0,v_delivery_fee,0,v_courier_fee,
    v_brand_id,v_pricing_version_id,'haversine_straight_line',0
  ) RETURNING id INTO v_order_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_brand_product_markup_enabled := false;
    v_brand_product_markup := 0;
    v_offer := NULL;
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 50 THEN RAISE EXCEPTION 'INVALID_ITEM_QUANTITY'; END IF;

    SELECT * INTO v_product
    FROM public.products p
    WHERE p.id = v_product_id
      AND p.store_id = v_branch.store_id
      AND p.status = 'approved'
      AND p.is_available = true
    FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_NOT_AVAILABLE'; END IF;

    v_base_price := v_product.price_mad;
    v_price_source_snapshot := jsonb_build_object(
      'source','approved_operational_product',
      'product_id',v_product.id,
      'store_id',v_product.store_id
    );

    IF v_product.brand_product_id IS NOT NULL THEN
      IF v_brand_id IS NULL THEN RAISE EXCEPTION 'STORE_BRAND_NOT_CONFIGURED'; END IF;

      SELECT bp.markup_enabled, bp.markup_dh
        INTO v_brand_product_markup_enabled, v_brand_product_markup
      FROM public.brand_products bp
      WHERE bp.id = v_product.brand_product_id
        AND bp.brand_id = v_brand_id
        AND bp.status = 'approved'
      FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'BRAND_PRODUCT_NOT_AVAILABLE'; END IF;

      SELECT * INTO v_offer
      FROM public.branch_product_offers o
      WHERE o.branch_id = v_branch.id
        AND o.store_id = v_branch.store_id
        AND o.brand_id = v_brand_id
        AND o.brand_product_id = v_product.brand_product_id
        AND o.operational_product_id = v_product.id
        AND o.price_source_status = 'merchant_confirmed'
        AND o.is_available = true
      FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'BRANCH_PRODUCT_OFFER_NOT_CONFIRMED'; END IF;

      v_base_price := v_offer.price_mad;
      v_price_source_snapshot := jsonb_build_object(
        'source','merchant_confirmed_branch_offer',
        'offer_id',v_offer.id,
        'confirmed_at',v_offer.confirmed_at,
        'confirmed_by',v_offer.confirmed_by,
        'branch_id',v_offer.branch_id
      );
    END IF;

    IF v_item->>'expected_price_mad' IS NULL
       OR (v_item->>'expected_price_mad')::numeric <> v_base_price THEN
      RAISE EXCEPTION 'PRICE_CHANGED';
    END IF;

    v_option_ids := ARRAY[]::uuid[];
    IF v_item ? 'option_ids' THEN
      IF jsonb_typeof(v_item->'option_ids') IS DISTINCT FROM 'array'
         OR jsonb_array_length(v_item->'option_ids') > 40 THEN
        RAISE EXCEPTION 'INVALID_PRODUCT_OPTIONS';
      END IF;
      SELECT coalesce(array_agg(DISTINCT value::uuid),ARRAY[]::uuid[])
        INTO v_option_ids
      FROM jsonb_array_elements_text(v_item->'option_ids');
      IF cardinality(v_option_ids) <> jsonb_array_length(v_item->'option_ids') THEN
        RAISE EXCEPTION 'DUPLICATE_PRODUCT_OPTIONS';
      END IF;
    END IF;

    IF EXISTS (
      SELECT 1 FROM unnest(v_option_ids) selected(id)
      LEFT JOIN public.product_options o ON o.id = selected.id AND o.is_active = true
      LEFT JOIN public.product_option_groups g ON g.id = o.group_id
      WHERE o.id IS NULL OR g.product_id <> v_product.id OR g.is_active = false
    ) THEN
      RAISE EXCEPTION 'INVALID_PRODUCT_OPTIONS';
    END IF;

    FOR v_group IN
      SELECT g.id,g.title,g.min_select,g.max_select,g.is_required,g.selection_type
      FROM public.product_option_groups g
      WHERE g.product_id = v_product.id AND g.is_active = true
    LOOP
      SELECT count(*) INTO v_selected_count
      FROM public.product_options o
      WHERE o.group_id = v_group.id AND o.is_active = true AND o.id = ANY(v_option_ids);
      IF v_selected_count < greatest(v_group.min_select,CASE WHEN v_group.is_required THEN 1 ELSE 0 END)
         OR v_selected_count > v_group.max_select THEN
        RAISE EXCEPTION 'PRODUCT_OPTION_SELECTION_INVALID';
      END IF;
    END LOOP;

    IF EXISTS (
      SELECT 1 FROM unnest(v_option_ids) selected(id)
      JOIN public.product_options o ON o.id = selected.id
      LEFT JOIN public.product_option_groups g ON g.id = o.group_id
      WHERE g.product_id = v_product.id AND g.is_active = true
        AND (SELECT count(*) FROM public.product_options sibling
             WHERE sibling.group_id = g.id AND sibling.is_active = true
               AND sibling.id = ANY(v_option_ids)) > g.max_select
    ) THEN
      RAISE EXCEPTION 'PRODUCT_OPTION_SELECTION_INVALID';
    END IF;

    SELECT
      coalesce(sum(o.price_delta_mad),0)::numeric(10,2),
      coalesce(jsonb_agg(jsonb_build_object(
        'group_id',g.id,'group_name',g.title,'option_id',o.id,
        'option_name',o.name,'price_delta_mad',o.price_delta_mad
      ) ORDER BY g.display_order,o.display_order),'[]'::jsonb)
    INTO v_customization_total,v_customization_snapshot
    FROM public.product_options o
    LEFT JOIN public.product_option_groups g ON g.id = o.group_id
    WHERE o.id = ANY(v_option_ids)
      AND o.is_active = true
      AND g.product_id = v_product.id
      AND g.is_active = true;

    -- Explicit precedence: product-specific enabled markup overrides brand-product
    -- markup, which overrides brand-level markup. Values are never added together.
    v_markup := private.resolve_product_markup(v_product.id,v_brand_id);

    v_final_unit_price := v_base_price + v_customization_total + v_markup;
    v_markup_total := v_markup_total + (v_markup * v_qty);

    INSERT INTO public.order_items(
      order_id,product_id,product_name_snapshot,unit_price_mad,quantity,line_total_mad,
      customization_snapshot,customization_total_mad,brand_product_id,
      unit_price_snapshot,options_snapshot,markup_applied_snapshot,price_source_snapshot
    ) VALUES (
      v_order_id,v_product.id,v_product.name,v_base_price + v_customization_total,
      v_qty,v_final_unit_price * v_qty,
      v_customization_snapshot,v_customization_total,v_product.brand_product_id,
      v_base_price,v_customization_snapshot,v_markup,v_price_source_snapshot
    );

    v_subtotal := v_subtotal + (v_final_unit_price * v_qty);
  END LOOP;

  v_total := v_subtotal + v_delivery_fee;
  UPDATE public.orders
  SET subtotal_mad = v_subtotal,
      total_mad = v_total,
      markup_total_mad = v_markup_total
  WHERE id = v_order_id;

  RETURN v_order_id;
END;
$function$;

-- Clients must enter through create_order_idempotent so the unique request
-- key is reserved before the order mutation. The SECURITY DEFINER wrapper
-- invokes this internal implementation as its owner.
REVOKE ALL ON FUNCTION public.create_order(uuid,text,double precision,double precision,numeric,jsonb)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Manager-only RPCs for catalogue, offers and markup
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_upsert_brand(
  p_id uuid, p_name text, p_slug text, p_code text, p_category text, p_status text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  IF p_status NOT IN ('hidden','approved','suspended','archived') THEN RAISE EXCEPTION 'INVALID_BRAND_STATUS'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.brands(name,slug,code,category,status)
    VALUES (trim(p_name),lower(trim(p_slug)),upper(trim(p_code)),p_category,p_status)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.brands
    SET name=trim(p_name),slug=lower(trim(p_slug)),code=upper(trim(p_code)),
        category=p_category,status=p_status,updated_at=now()
    WHERE id=p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'BRAND_NOT_FOUND'; END IF;
  END IF;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_upsert_brand_product(
  p_id uuid,p_brand_id uuid,p_name text,p_slug text,p_code text,p_category text,p_description text,p_status text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.brands WHERE id=p_brand_id AND status IN ('hidden','approved')) THEN
    RAISE EXCEPTION 'BRAND_NOT_AVAILABLE';
  END IF;
  IF p_status NOT IN ('hidden','approved','suspended','archived') THEN RAISE EXCEPTION 'INVALID_BRAND_PRODUCT_STATUS'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.brand_products(brand_id,name,slug,code,category,description,status)
    VALUES (p_brand_id,trim(p_name),lower(trim(p_slug)),upper(trim(p_code)),p_category,nullif(trim(p_description),''),p_status)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.brand_products
    SET brand_id=p_brand_id,name=trim(p_name),slug=lower(trim(p_slug)),code=upper(trim(p_code)),
        category=p_category,description=nullif(trim(p_description),''),status=p_status,updated_at=now()
    WHERE id=p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'BRAND_PRODUCT_NOT_FOUND'; END IF;
  END IF;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_store_brand(p_store_id uuid,p_brand_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  IF p_brand_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.brands WHERE id=p_brand_id AND status='approved') THEN
    RAISE EXCEPTION 'BRAND_NOT_AVAILABLE';
  END IF;
  UPDATE public.stores SET brand_id=p_brand_id,updated_at=now() WHERE id=p_store_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'STORE_NOT_FOUND'; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_link_product_to_brand_product(p_product_id uuid,p_brand_product_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_store_brand uuid; v_product_brand uuid;
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  SELECT s.brand_id INTO v_store_brand
  FROM public.products p JOIN public.stores s ON s.id=p.store_id
  WHERE p.id=p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_NOT_FOUND'; END IF;

  IF p_brand_product_id IS NOT NULL THEN
    SELECT brand_id INTO v_product_brand FROM public.brand_products
    WHERE id=p_brand_product_id AND status IN ('hidden','approved');
    IF NOT FOUND OR v_product_brand IS DISTINCT FROM v_store_brand THEN
      RAISE EXCEPTION 'PRODUCT_BRAND_RELATIONSHIP_MISMATCH';
    END IF;
  END IF;

  UPDATE public.products
  SET brand_product_id=p_brand_product_id,updated_at=now()
  WHERE id=p_product_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_markup(
  p_target_type text,p_target_id uuid,p_enabled boolean,p_markup_dh numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  IF p_target_type NOT IN ('brand','brand_product','product') THEN RAISE EXCEPTION 'INVALID_MARKUP_TARGET'; END IF;
  IF p_enabled IS NULL OR p_markup_dh IS NULL OR p_markup_dh < 0 THEN RAISE EXCEPTION 'INVALID_MARKUP'; END IF;

  IF p_target_type='brand' THEN
    UPDATE public.brands SET markup_enabled=p_enabled,markup_dh=p_markup_dh,updated_at=now() WHERE id=p_target_id;
  ELSIF p_target_type='brand_product' THEN
    UPDATE public.brand_products SET markup_enabled=p_enabled,markup_dh=p_markup_dh,updated_at=now() WHERE id=p_target_id;
  ELSE
    UPDATE public.products SET markup_enabled=p_enabled,markup_dh=p_markup_dh,updated_at=now() WHERE id=p_target_id;
  END IF;

  IF NOT FOUND THEN RAISE EXCEPTION 'MARKUP_TARGET_NOT_FOUND'; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_branch_product_offer(
  p_branch_id uuid,p_brand_product_id uuid,p_operational_product_id uuid,
  p_price_mad numeric,p_is_available boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_offer_id uuid; v_store_id uuid; v_brand_id uuid;
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  SELECT b.store_id,s.brand_id INTO v_store_id,v_brand_id
  FROM public.store_branches b JOIN public.stores s ON s.id=b.store_id
  WHERE b.id=p_branch_id AND s.status='approved' AND b.status='approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'BRANCH_NOT_AVAILABLE'; END IF;

  INSERT INTO public.branch_product_offers(
    store_id,branch_id,brand_id,brand_product_id,operational_product_id,
    price_mad,price_source_status,is_available,confirmed_at,confirmed_by
  )
  VALUES(
    v_store_id,p_branch_id,v_brand_id,p_brand_product_id,p_operational_product_id,
    p_price_mad,'merchant_confirmed',p_is_available,now(),(select auth.uid())
  )
  ON CONFLICT (branch_id,brand_product_id)
  DO UPDATE SET operational_product_id=excluded.operational_product_id,
    price_mad=excluded.price_mad,price_source_status='merchant_confirmed',
    is_available=excluded.is_available,confirmed_at=now(),confirmed_by=(select auth.uid()),updated_at=now()
  RETURNING id INTO v_offer_id;
  RETURN v_offer_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_upsert_featured_offer(
  p_id uuid,p_brand_id uuid,p_brand_product_id uuid,p_sort_order integer,
  p_starts_at timestamptz,p_ends_at timestamptz,p_status text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  IF ((p_brand_id IS NULL) = (p_brand_product_id IS NULL))
     OR p_ends_at <= p_starts_at
     OR p_sort_order < 0
     OR p_status NOT IN ('draft','active','paused','archived') THEN
    RAISE EXCEPTION 'INVALID_FEATURED_OFFER';
  END IF;

  IF p_brand_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.brands WHERE id=p_brand_id AND status='approved') THEN
    RAISE EXCEPTION 'FEATURED_BRAND_NOT_APPROVED';
  END IF;
  IF p_brand_product_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.brand_products bp JOIN public.brands b ON b.id=bp.brand_id
    WHERE bp.id=p_brand_product_id AND bp.status='approved' AND b.status='approved'
  ) THEN
    RAISE EXCEPTION 'FEATURED_PRODUCT_NOT_APPROVED';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.featured_offers(
      brand_id,brand_product_id,sort_order,starts_at,ends_at,status,created_by
    ) VALUES(p_brand_id,p_brand_product_id,p_sort_order,p_starts_at,p_ends_at,p_status,(select auth.uid()))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.featured_offers
    SET brand_id=p_brand_id,brand_product_id=p_brand_product_id,
        sort_order=p_sort_order,starts_at=p_starts_at,ends_at=p_ends_at,status=p_status,updated_at=now()
    WHERE id=p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'FEATURED_OFFER_NOT_FOUND'; END IF;
  END IF;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_publish_delivery_pricing_version(
  p_version_name text,p_effective_from timestamptz,p_tiers jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_version_id uuid;
  v_previous_version uuid;
  v_active_from timestamptz;
  v_count integer;
  v_bad integer;
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  IF length(trim(coalesce(p_version_name,''))) < 3 OR p_effective_from IS NULL
     OR p_effective_from > now()
     OR jsonb_typeof(p_tiers) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_tiers) <> 4 THEN
    RAISE EXCEPTION 'INVALID_DELIVERY_PRICING_VERSION';
  END IF;

  PERFORM pg_advisory_xact_lock(20261211, 4202);

  WITH t AS (
    SELECT
      (x->>'tier_code')::text AS tier_code,
      (x->>'tier_name')::text AS tier_name,
      (x->>'min_distance_km')::numeric AS min_distance_km,
      nullif(x->>'max_distance_km','')::numeric AS max_distance_km,
      coalesce((x->>'min_exclusive')::boolean,false) AS min_exclusive,
      (x->>'customer_fee_mad')::numeric AS customer_fee_mad,
      (x->>'courier_fee_mad')::numeric AS courier_fee_mad,
      row_number() OVER (ORDER BY (x->>'min_distance_km')::numeric) AS rn
    FROM jsonb_array_elements(p_tiers) x
  ), bad AS (
    SELECT count(*)::integer AS bad_count
    FROM t
    WHERE tier_code IS NULL OR tier_name IS NULL
       OR min_distance_km IS NULL OR min_distance_km < 0
       OR (max_distance_km IS NOT NULL AND max_distance_km <= min_distance_km)
       OR customer_fee_mad IS NULL OR customer_fee_mad < 0
       OR courier_fee_mad IS NULL OR courier_fee_mad < 0
       OR (rn=1 AND (min_distance_km<>0 OR min_exclusive))
       OR (rn>1 AND NOT min_exclusive)
       OR (rn=4 AND max_distance_km IS NOT NULL)
       OR (rn<4 AND max_distance_km IS NULL)
  )
  SELECT bad_count INTO v_bad FROM bad;
  IF v_bad <> 0 THEN RAISE EXCEPTION 'INVALID_DELIVERY_PRICING_TIER_VALUES'; END IF;

  WITH t AS (
    SELECT (x->>'min_distance_km')::numeric AS min_distance_km,
      nullif(x->>'max_distance_km','')::numeric AS max_distance_km,
      row_number() OVER (ORDER BY (x->>'min_distance_km')::numeric) AS rn,
      lag(nullif(x->>'max_distance_km','')::numeric) OVER (ORDER BY (x->>'min_distance_km')::numeric) AS previous_max
    FROM jsonb_array_elements(p_tiers) x
  )
  SELECT count(*)::integer INTO v_count
  FROM t WHERE rn>1 AND min_distance_km<>previous_max;
  IF v_count <> 0 THEN RAISE EXCEPTION 'DELIVERY_PRICING_TIERS_HAVE_GAPS_OR_OVERLAP'; END IF;

  SELECT id,effective_from INTO v_previous_version,v_active_from
  FROM public.delivery_pricing_versions
  WHERE status='active'
  FOR UPDATE;

  IF v_previous_version IS NOT NULL AND p_effective_from < v_active_from THEN
    RAISE EXCEPTION 'NEW_PRICING_VERSION_MUST_NOT_PRECEDE_CURRENT';
  END IF;

  UPDATE public.delivery_pricing_versions
  SET status='superseded',effective_to=p_effective_from
  WHERE id=v_previous_version;

  INSERT INTO public.delivery_pricing_versions(version_name,status,effective_from,created_by)
  VALUES(trim(p_version_name),'active',p_effective_from,(select auth.uid()))
  RETURNING id INTO v_version_id;

  INSERT INTO public.delivery_pricing_tiers(
    version_id,tier_code,tier_name,min_distance_km,max_distance_km,min_exclusive,
    customer_fee_mad,courier_fee_mad
  )
  SELECT
    v_version_id,
    x->>'tier_code',
    x->>'tier_name',
    (x->>'min_distance_km')::numeric,
    nullif(x->>'max_distance_km','')::numeric,
    coalesce((x->>'min_exclusive')::boolean,false),
    (x->>'customer_fee_mad')::numeric,
    (x->>'courier_fee_mad')::numeric
  FROM jsonb_array_elements(p_tiers) x;

  RETURN v_version_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_delivery_pricing_audit(p_limit integer DEFAULT 50)
RETURNS TABLE(id bigint,version_id uuid,tier_id uuid,actor_id uuid,action text,before_state jsonb,after_state jsonb,created_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'INVALID_AUDIT_LIMIT'; END IF;
  RETURN QUERY
  SELECT a.id,a.version_id,a.tier_id,a.actor_id,a.action,a.before_state,a.after_state,a.created_at
  FROM private.delivery_pricing_audit a ORDER BY a.created_at DESC,a.id DESC LIMIT p_limit;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Image asset rights workflow and private Storage bucket
-- ---------------------------------------------------------------------------

CREATE TABLE public.product_image_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  brand_id uuid REFERENCES public.brands(id) ON DELETE RESTRICT,
  brand_product_id uuid REFERENCES public.brand_products(id) ON DELETE RESTRICT,
  product_id uuid REFERENCES public.products(id) ON DELETE RESTRICT,
  storage_path text NOT NULL UNIQUE,
  source_type text NOT NULL CHECK (source_type IN ('merchant_supplied','original_photography','ai_generated','stock')),
  rights_status text NOT NULL DEFAULT 'pending' CHECK (rights_status IN ('pending','approved','rejected')),
  rights_evidence text,
  submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_image_asset_one_target CHECK (num_nonnulls(brand_id,brand_product_id,product_id)=1),
  CONSTRAINT product_image_asset_approval_evidence CHECK (
    rights_status <> 'approved'
    OR (rights_evidence IS NOT NULL AND length(btrim(rights_evidence)) >= 8
        AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  )
);
CREATE INDEX product_image_assets_store_status_idx ON public.product_image_assets(store_id,rights_status);
CREATE INDEX product_image_assets_product_status_idx ON public.product_image_assets(product_id,rights_status);
CREATE INDEX product_image_assets_brand_product_status_idx ON public.product_image_assets(brand_product_id,rights_status);

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('product-images','product-images',false,5242880,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE
SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION private.validate_product_image_asset()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_store_brand uuid;
BEGIN
  SELECT brand_id INTO v_store_brand FROM public.stores WHERE id=NEW.store_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'IMAGE_ASSET_STORE_NOT_FOUND'; END IF;

  IF NEW.brand_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.brands WHERE id=NEW.brand_id AND status IN ('hidden','approved')) THEN
      RAISE EXCEPTION 'IMAGE_ASSET_BRAND_NOT_FOUND';
    END IF;
    IF v_store_brand IS NOT NULL AND v_store_brand <> NEW.brand_id THEN
      RAISE EXCEPTION 'IMAGE_ASSET_STORE_BRAND_MISMATCH';
    END IF;
  ELSIF NEW.brand_product_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.brand_products bp
      WHERE bp.id=NEW.brand_product_id AND bp.brand_id IS NOT DISTINCT FROM v_store_brand
    ) THEN RAISE EXCEPTION 'IMAGE_ASSET_BRAND_PRODUCT_MISMATCH'; END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.products p WHERE p.id=NEW.product_id AND p.store_id=NEW.store_id
    ) THEN RAISE EXCEPTION 'IMAGE_ASSET_PRODUCT_STORE_MISMATCH'; END IF;
  END IF;

  IF NEW.storage_path !~ ('^' || NEW.store_id::text || '/[^/].+$') THEN
    RAISE EXCEPTION 'IMAGE_ASSET_STORAGE_PATH_MUST_BE_STORE_SCOPED';
  END IF;

  IF TG_OP='UPDATE' AND OLD.rights_status='approved'
     AND NEW.rights_status='pending' AND NOT (select private.is_admin()) THEN
    RAISE EXCEPTION 'ONLY_ADMIN_CAN_REOPEN_APPROVED_IMAGE';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.validate_product_image_asset()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER product_image_assets_relationship_guard
BEFORE INSERT OR UPDATE ON public.product_image_assets
FOR EACH ROW EXECUTE FUNCTION private.validate_product_image_asset();

CREATE OR REPLACE FUNCTION public.admin_review_product_image_asset(
  p_asset_id uuid,p_approved boolean,p_rights_evidence text,p_rejection_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT (select private.is_admin()) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;

  IF p_approved AND (p_rights_evidence IS NULL OR length(btrim(p_rights_evidence)) < 8) THEN
    RAISE EXCEPTION 'IMAGE_RIGHTS_EVIDENCE_REQUIRED';
  END IF;

  UPDATE public.product_image_assets
  SET rights_status=CASE WHEN p_approved THEN 'approved' ELSE 'rejected' END,
      rights_evidence=CASE WHEN p_approved THEN trim(p_rights_evidence) ELSE rights_evidence END,
      reviewed_by=(select auth.uid()),
      reviewed_at=now(),
      rejection_reason=CASE WHEN p_approved THEN NULL ELSE left(trim(coalesce(p_rejection_reason,'')),500) END,
      updated_at=now()
  WHERE id=p_asset_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'IMAGE_ASSET_NOT_FOUND'; END IF;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 8. Manager-only SELECT via RLS, safe public reads, no direct client DML
-- ---------------------------------------------------------------------------

ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brand_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_product_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.featured_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_pricing_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_pricing_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_image_assets ENABLE ROW LEVEL SECURITY;

CREATE POLICY brands_public_or_admin_read ON public.brands
FOR SELECT TO anon,authenticated
USING (status='approved' OR (select private.is_admin()));

CREATE POLICY brand_products_public_or_admin_read ON public.brand_products
FOR SELECT TO anon,authenticated
USING (
  status='approved'
  AND EXISTS (SELECT 1 FROM public.brands b WHERE b.id=brand_id AND b.status='approved')
  OR (select private.is_admin())
);

CREATE POLICY branch_product_offers_public_or_admin_read ON public.branch_product_offers
FOR SELECT TO anon,authenticated
USING (
  (select private.is_admin())
  OR (
    price_source_status='merchant_confirmed' AND is_available=true
    AND EXISTS (
      SELECT 1 FROM public.brands b
      JOIN public.brand_products bp ON bp.brand_id=b.id
      JOIN public.stores s ON s.brand_id=b.id
      JOIN public.store_branches br ON br.store_id=s.id
      WHERE bp.id=brand_product_id AND b.status='approved'
        AND bp.status='approved' AND s.status='approved'
        AND br.id=branch_product_offers.branch_id
    )
  )
);

CREATE POLICY featured_offers_public_or_admin_read ON public.featured_offers
FOR SELECT TO anon,authenticated
USING (
  (select private.is_admin())
  OR (
    status='active' AND starts_at<=now() AND ends_at>now()
    AND (
      (brand_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.brands b WHERE b.id=brand_id AND b.status='approved'))
      OR
      (brand_product_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.brand_products bp JOIN public.brands b ON b.id=bp.brand_id
        WHERE bp.id=brand_product_id AND bp.status='approved' AND b.status='approved'
      ))
    )
  )
);

CREATE POLICY delivery_pricing_versions_admin_read ON public.delivery_pricing_versions
FOR SELECT TO authenticated USING ((select private.is_admin()));
CREATE POLICY delivery_pricing_tiers_admin_read ON public.delivery_pricing_tiers
FOR SELECT TO authenticated USING ((select private.is_admin()));

CREATE POLICY product_image_assets_read_approved_or_manager ON public.product_image_assets
FOR SELECT TO anon,authenticated
USING (
  (select private.is_admin())
  OR (rights_status='approved' AND (
    (brand_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.brands b WHERE b.id=brand_id AND b.status='approved'))
    OR (brand_product_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.brand_products bp JOIN public.brands b ON b.id=bp.brand_id WHERE bp.id=brand_product_id AND bp.status='approved' AND b.status='approved'))
    OR (product_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.products p JOIN public.stores s ON s.id=p.store_id WHERE p.id=product_id AND p.status='approved' AND p.is_available=true AND s.status='approved'))
  ))
  OR (select private.is_store_member(store_id))
);

CREATE POLICY product_image_assets_submit_member ON public.product_image_assets
FOR INSERT TO authenticated
WITH CHECK (
  rights_status='pending'
  AND submitted_by=(select auth.uid())
  AND ((select private.is_store_member(store_id)) OR (select private.is_admin()))
);

-- Safe catalogue views expose only approved fields and no raw licence evidence or source URLs.
CREATE OR REPLACE VIEW public.customer_brands
WITH (security_invoker=true,security_barrier=true)
AS
SELECT id,name,slug,code,category,logo_url
FROM public.brands
WHERE status='approved';

CREATE OR REPLACE VIEW public.customer_brand_products
WITH (security_invoker=true,security_barrier=true)
AS
SELECT bp.id,bp.brand_id,bp.name,bp.slug,bp.code,bp.category,bp.description
FROM public.brand_products bp
JOIN public.brands b ON b.id=bp.brand_id
WHERE bp.status='approved' AND b.status='approved';

CREATE OR REPLACE VIEW public.customer_branch_product_offers
WITH (security_invoker=true,security_barrier=true)
AS
SELECT o.id,o.branch_id,o.brand_id,o.brand_product_id,o.operational_product_id,o.price_mad
FROM public.branch_product_offers o
JOIN public.brands b ON b.id=o.brand_id
JOIN public.brand_products bp ON bp.id=o.brand_product_id
JOIN public.store_branches br ON br.id=o.branch_id
JOIN public.stores s ON s.id=o.store_id
WHERE o.price_source_status='merchant_confirmed'
  AND o.is_available=true
  AND b.status='approved' AND bp.status='approved'
  AND br.status='approved' AND br.is_open=true AND s.status='approved';

CREATE OR REPLACE VIEW public.customer_featured_offers
WITH (security_invoker=true,security_barrier=true)
AS
SELECT id,brand_id,brand_product_id,sort_order,starts_at,ends_at
FROM public.featured_offers
WHERE status='active' AND starts_at<=now() AND ends_at>now();

GRANT SELECT (id,name,slug,code,category,logo_url,status) ON public.brands TO anon;
GRANT SELECT ON public.brands TO authenticated;
GRANT SELECT (id,brand_id,name,slug,code,category,description,status) ON public.brand_products TO anon;
GRANT SELECT ON public.brand_products TO authenticated;
GRANT SELECT (id,store_id,branch_id,brand_id,brand_product_id,operational_product_id,price_mad,price_source_status,is_available) ON public.branch_product_offers TO anon;
GRANT SELECT ON public.branch_product_offers TO authenticated;
GRANT SELECT (id,brand_id,brand_product_id,sort_order,starts_at,ends_at,status) ON public.featured_offers TO anon;
GRANT SELECT ON public.featured_offers TO authenticated;
GRANT SELECT ON public.delivery_pricing_versions,public.delivery_pricing_tiers TO authenticated;
GRANT SELECT (id,store_id,brand_id,brand_product_id,product_id,storage_path,source_type,rights_status,is_primary) ON public.product_image_assets TO anon;
GRANT SELECT ON public.product_image_assets TO authenticated;

GRANT SELECT ON public.customer_brands,public.customer_brand_products,
  public.customer_branch_product_offers,public.customer_featured_offers TO anon,authenticated;

REVOKE INSERT,UPDATE,DELETE ON public.brands,public.brand_products,
  public.branch_product_offers,public.featured_offers,public.delivery_pricing_versions,
  public.delivery_pricing_tiers,public.product_image_assets
  FROM PUBLIC,anon,authenticated;

GRANT INSERT (
  store_id,brand_id,brand_product_id,product_id,storage_path,source_type,
  rights_status,rights_evidence,submitted_by,is_primary
) ON public.product_image_assets TO authenticated;

-- Storage object writes are scoped to a member's own approved store folder or to a JIB admin.
CREATE POLICY product_images_member_or_admin_upload ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='product-images'
  AND (
    (select private.is_admin())
    OR (
      (storage.foldername(name))[1] IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.store_members m
        JOIN public.stores s ON s.id=m.store_id
        WHERE m.user_id=(select auth.uid())
          AND m.store_id::text=(storage.foldername(name))[1]
          AND s.status='approved'
      )
    )
  )
);

CREATE POLICY product_images_approved_asset_read ON storage.objects
FOR SELECT TO anon,authenticated
USING (
  bucket_id='product-images'
  AND EXISTS (
    SELECT 1 FROM public.product_image_assets a
    WHERE a.storage_path=name AND a.rights_status='approved'
      AND (
        (a.brand_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.brands b WHERE b.id=a.brand_id AND b.status='approved'))
        OR (a.brand_product_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.brand_products bp JOIN public.brands b ON b.id=bp.brand_id WHERE bp.id=a.brand_product_id AND bp.status='approved' AND b.status='approved'))
        OR (a.product_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.products p JOIN public.stores s ON s.id=p.store_id WHERE p.id=a.product_id AND p.status='approved' AND p.is_available=true AND s.status='approved'))
      )
  )
);

CREATE POLICY product_images_member_or_admin_delete ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id='product-images'
  AND (
    (select private.is_admin())
    OR (storage.foldername(name))[1] IN (
      SELECT m.store_id::text FROM public.store_members m WHERE m.user_id=(select auth.uid())
    )
  )
);

-- ---------------------------------------------------------------------------
-- 9. Audit integration for manager-owned catalogue/pricing changes
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.jib_admin_audit_state(p_table_name text,p_row jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  SELECT CASE p_table_name
    WHEN 'brands' THEN jsonb_strip_nulls(jsonb_build_object('name',p_row->'name','slug',p_row->'slug','code',p_row->'code','category',p_row->'category','status',p_row->'status','markup_enabled',p_row->'markup_enabled','markup_dh',p_row->'markup_dh'))
    WHEN 'brand_products' THEN jsonb_strip_nulls(jsonb_build_object('brand_id',p_row->'brand_id','name',p_row->'name','slug',p_row->'slug','code',p_row->'code','status',p_row->'status','markup_enabled',p_row->'markup_enabled','markup_dh',p_row->'markup_dh'))
    WHEN 'branch_product_offers' THEN jsonb_strip_nulls(jsonb_build_object('branch_id',p_row->'branch_id','brand_product_id',p_row->'brand_product_id','price_mad',p_row->'price_mad','price_source_status',p_row->'price_source_status','is_available',p_row->'is_available'))
    WHEN 'featured_offers' THEN jsonb_strip_nulls(jsonb_build_object('brand_id',p_row->'brand_id','brand_product_id',p_row->'brand_product_id','sort_order',p_row->'sort_order','starts_at',p_row->'starts_at','ends_at',p_row->'ends_at','status',p_row->'status'))
    WHEN 'delivery_pricing_versions' THEN jsonb_strip_nulls(jsonb_build_object('version_name',p_row->'version_name','status',p_row->'status','effective_from',p_row->'effective_from','effective_to',p_row->'effective_to'))
    WHEN 'delivery_pricing_tiers' THEN jsonb_strip_nulls(jsonb_build_object('version_id',p_row->'version_id','tier_code',p_row->'tier_code','tier_name',p_row->'tier_name','min_distance_km',p_row->'min_distance_km','max_distance_km',p_row->'max_distance_km','customer_fee_mad',p_row->'customer_fee_mad','courier_fee_mad',p_row->'courier_fee_mad'))
    WHEN 'product_image_assets' THEN jsonb_strip_nulls(jsonb_build_object('store_id',p_row->'store_id','brand_id',p_row->'brand_id','brand_product_id',p_row->'brand_product_id','product_id',p_row->'product_id','source_type',p_row->'source_type','rights_status',p_row->'rights_status','is_primary',p_row->'is_primary'))
    WHEN 'stores' THEN jsonb_strip_nulls(jsonb_build_object('name',p_row->'name','category',p_row->'category','city',p_row->'city','status',p_row->'status','brand_id',p_row->'brand_id'))
    WHEN 'store_branches' THEN jsonb_strip_nulls(jsonb_build_object('name',p_row->'name','status',p_row->'status','is_open',p_row->'is_open','hours_mode',p_row->'hours_mode','timezone',p_row->'timezone','availability_override',p_row->'availability_override','opening_hours',p_row->'opening_hours'))
    WHEN 'products' THEN jsonb_strip_nulls(jsonb_build_object('name',p_row->'name','status',p_row->'status','is_available',p_row->'is_available','price_mad',p_row->'price_mad','image_rights_status',p_row->'image_rights_status','brand_product_id',p_row->'brand_product_id','markup_enabled',p_row->'markup_enabled','markup_dh',p_row->'markup_dh'))
    WHEN 'catalog_import_stores' THEN jsonb_strip_nulls(jsonb_build_object('store_name',p_row->'store_name','approval_status',p_row->'approval_status','partnership_status',p_row->'partnership_status','coverage_status',p_row->'coverage_status'))
    WHEN 'catalog_import_products' THEN jsonb_strip_nulls(jsonb_build_object('product_name',p_row->'product_name','approval_status',p_row->'approval_status','jib_price_mad',p_row->'jib_price_mad','price_source_status',p_row->'price_source_status','image_rights_status',p_row->'image_rights_status'))
    WHEN 'courier_profiles' THEN jsonb_strip_nulls(jsonb_build_object('kyc_status',p_row->'kyc_status','is_approved',p_row->'is_approved','is_online',p_row->'is_online','city',p_row->'city','vehicle_type',p_row->'vehicle_type'))
    WHEN 'delivery_settings' THEN jsonb_strip_nulls(jsonb_build_object('delivery_fee_enabled',p_row->'delivery_fee_enabled'))
    WHEN 'orders' THEN jsonb_strip_nulls(jsonb_build_object('status',p_row->'status','payment_status',p_row->'payment_status','courier_id',p_row->'courier_id','total_mad',p_row->'total_mad'))
    WHEN 'courier_settlements' THEN jsonb_strip_nulls(jsonb_build_object('courier_id',p_row->'courier_id','period_start',p_row->'period_start','period_end',p_row->'period_end','delivery_earnings_mad',p_row->'delivery_earnings_mad','status',p_row->'status','paid_at',p_row->'paid_at'))
    WHEN 'courier_wallet_ledger' THEN jsonb_strip_nulls(jsonb_build_object('courier_id',p_row->'courier_id','order_id',p_row->'order_id','entry_type',p_row->'entry_type','amount_mad',p_row->'amount_mad'))
    ELSE '{}'::jsonb
  END;
$function$;

CREATE TRIGGER jib_admin_audit_brands
AFTER INSERT OR UPDATE OR DELETE ON public.brands
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

CREATE TRIGGER jib_admin_audit_brand_products
AFTER INSERT OR UPDATE OR DELETE ON public.brand_products
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

CREATE TRIGGER jib_admin_audit_branch_product_offers
AFTER INSERT OR UPDATE OR DELETE ON public.branch_product_offers
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

CREATE TRIGGER jib_admin_audit_featured_offers
AFTER INSERT OR UPDATE OR DELETE ON public.featured_offers
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

CREATE TRIGGER jib_admin_audit_product_image_assets
AFTER INSERT OR UPDATE OR DELETE ON public.product_image_assets
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

-- ---------------------------------------------------------------------------
-- 10. Function ACLs, updated_at triggers, and safe legacy catalog-order closure
-- ---------------------------------------------------------------------------

CREATE TRIGGER brands_set_updated_at BEFORE UPDATE ON public.brands
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER brand_products_set_updated_at BEFORE UPDATE ON public.brand_products
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER branch_product_offers_set_updated_at BEFORE UPDATE ON public.branch_product_offers
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER featured_offers_set_updated_at BEFORE UPDATE ON public.featured_offers
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER product_image_assets_set_updated_at BEFORE UPDATE ON public.product_image_assets
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

REVOKE ALL ON FUNCTION public.admin_upsert_brand(uuid,text,text,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_upsert_brand_product(uuid,uuid,text,text,text,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_set_store_brand(uuid,uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_link_product_to_brand_product(uuid,uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_set_markup(text,uuid,boolean,numeric) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_set_branch_product_offer(uuid,uuid,uuid,numeric,boolean) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_upsert_featured_offer(uuid,uuid,uuid,integer,timestamptz,timestamptz,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_publish_delivery_pricing_version(text,timestamptz,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_list_delivery_pricing_audit(integer) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_review_product_image_asset(uuid,boolean,text,text) FROM PUBLIC,anon;

GRANT EXECUTE ON FUNCTION public.admin_upsert_brand(uuid,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_brand_product(uuid,uuid,text,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_store_brand(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_link_product_to_brand_product(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_markup(text,uuid,boolean,numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_branch_product_offer(uuid,uuid,uuid,numeric,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_featured_offer(uuid,uuid,uuid,integer,timestamptz,timestamptz,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_publish_delivery_pricing_version(text,timestamptz,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_delivery_pricing_audit(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_product_image_asset(uuid,boolean,text,text) TO authenticated;

-- catalog_orders is now legacy/read-only. Keep all existing rows and tables intact.
REVOKE ALL ON FUNCTION public.create_catalog_order(text,text,text,text,jsonb)
  FROM PUBLIC,anon,authenticated;
-- catalog_orders and its items remain queryable under existing read policies,
-- but no client role may mutate the legacy tables after the orders unification.
REVOKE INSERT,UPDATE,DELETE ON TABLE public.catalog_orders,public.catalog_order_items
  FROM PUBLIC,anon,authenticated;
-- Authenticated order participants can read their own order and item snapshots.
-- RLS restricts rows; column grants deliberately exclude raw customer GPS coordinates.
REVOKE SELECT ON TABLE public.orders FROM authenticated;
REVOKE SELECT (customer_latitude,customer_longitude) ON public.orders FROM authenticated;
GRANT SELECT
  (id,customer_id,customer_phone,store_id,branch_id,courier_id,status,payment_method,
   payment_status,delivery_address,estimated_distance_km,subtotal_mad,delivery_fee_mad,
   total_mad,courier_fee_mad,merchant_accepted_at,courier_assigned_at,picked_up_at,
   delivered_at,cancelled_at,created_at,updated_at,courier_route_sequence,
   brand_id,pricing_version_id,distance_method,markup_total_mad)
  ON public.orders TO authenticated;
GRANT SELECT ON TABLE public.order_items TO authenticated;

-- Retire both client-facing write RPC overloads; retain definitions for history.
REVOKE ALL ON FUNCTION public.create_catalog_order(text,text,text,text,double precision,double precision,jsonb)
  FROM PUBLIC,anon,authenticated;

COMMIT;
