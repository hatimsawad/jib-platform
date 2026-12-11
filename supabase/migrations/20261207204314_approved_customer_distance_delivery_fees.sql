-- Approved JIB customer delivery pricing (approved by the user on 2026-12-06).
-- Customer fees use straight-line Haversine distance; courier compensation remains separate.
-- Keep delivery_fee_enabled unchanged in this migration. Enable it only after the matching
-- customer frontend has been deployed and verified against get_delivery_quote.

CREATE OR REPLACE FUNCTION private.customer_delivery_fee_for_distance(p_distance_km numeric)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
BEGIN
  IF p_distance_km IS NULL OR p_distance_km < 0 THEN
    RAISE EXCEPTION 'INVALID_DISTANCE';
  END IF;

  RETURN CASE
    WHEN p_distance_km <= 5 THEN 12
    WHEN p_distance_km <= 13 THEN 22
    WHEN p_distance_km <= 20 THEN 30
    ELSE 50
  END;
END;
$function$;

REVOKE ALL ON FUNCTION private.customer_delivery_fee_for_distance(numeric)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_delivery_quote(
  p_branch_id uuid,
  p_customer_latitude double precision,
  p_customer_longitude double precision
)
RETURNS TABLE(
  branch_id uuid,
  estimated_distance_km numeric,
  customer_delivery_fee_mad numeric,
  courier_fee_mad numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_branch public.store_branches%ROWTYPE;
  v_distance numeric(8,2);
BEGIN
  IF p_customer_latitude IS NULL OR p_customer_longitude IS NULL
    OR p_customer_latitude NOT BETWEEN -90 AND 90
    OR p_customer_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'VALID_DELIVERY_LOCATION_REQUIRED';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_settings
    WHERE singleton = TRUE AND delivery_fee_enabled = TRUE
  ) THEN
    RAISE EXCEPTION 'DELIVERY_PRICING_NOT_CONFIGURED';
  END IF;

  SELECT b.* INTO v_branch
  FROM public.store_branches b
  JOIN public.stores s ON s.id = b.store_id
  WHERE b.id = p_branch_id
    AND b.status = 'approved'
    AND b.is_open = TRUE
    AND b.latitude IS NOT NULL
    AND b.longitude IS NOT NULL
    AND public.is_branch_open_now(b.id)
    AND s.status = 'approved';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BRANCH_NOT_AVAILABLE';
  END IF;

  v_distance := ROUND((
    6371 * 2 * ASIN(LEAST(1, SQRT(
      POWER(SIN(RADIANS((p_customer_latitude - v_branch.latitude) / 2)), 2) +
      COS(RADIANS(v_branch.latitude)) * COS(RADIANS(p_customer_latitude)) *
      POWER(SIN(RADIANS((p_customer_longitude - v_branch.longitude) / 2)), 2)
    )))
  )::numeric, 2);

  RETURN QUERY
  SELECT p_branch_id,
         v_distance,
         private.customer_delivery_fee_for_distance(v_distance),
         private.courier_fee_for_distance(v_distance);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_delivery_quote(uuid, double precision, double precision)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_delivery_quote(uuid, double precision, double precision)
  TO anon, authenticated;

-- Update the existing authoritative order RPC without changing its product, COD,
-- customization, stock/availability, or idempotency behavior.
DO $migration$
DECLARE
  v_definition text;
  v_old_compact text := $old_compact$
 select customer_delivery_fee_mad into v_delivery_fee from public.delivery_settings where singleton=true and delivery_fee_enabled=true;
 if not found then raise exception 'DELIVERY_PRICING_NOT_CONFIGURED'; end if;
 if p_expected_delivery_fee is null or p_expected_delivery_fee<>v_delivery_fee then raise exception 'DELIVERY_FEE_CHANGED'; end if;
$old_compact$;
  v_old text := $old$
  select customer_delivery_fee_mad into v_delivery_fee
  from public.delivery_settings
  where singleton = true and delivery_fee_enabled = true;
  if not found then raise exception 'DELIVERY_PRICING_NOT_CONFIGURED'; end if;
  if p_expected_delivery_fee is null or p_expected_delivery_fee<>v_delivery_fee then
    raise exception 'DELIVERY_FEE_CHANGED';
  end if;

$old$;
  v_new text := $new$
  if not exists (
    select 1 from public.delivery_settings
    where singleton = true and delivery_fee_enabled = true
  ) then
    raise exception 'DELIVERY_PRICING_NOT_CONFIGURED';
  end if;

$new$;
  v_anchor text := $anchor$  v_courier_fee := private.courier_fee_for_distance(v_distance);$anchor$;
  v_anchor_compact text := $anchor_compact$ v_courier_fee := private.courier_fee_for_distance(v_distance);$anchor_compact$;
  v_replacement text := $replacement$
  v_delivery_fee := private.customer_delivery_fee_for_distance(v_distance);
  if p_expected_delivery_fee is null or p_expected_delivery_fee <> v_delivery_fee then
    raise exception 'DELIVERY_FEE_CHANGED';
  end if;
  v_courier_fee := private.courier_fee_for_distance(v_distance);
$replacement$;
BEGIN
  v_definition := pg_get_functiondef(
    'public.create_order(uuid,text,double precision,double precision,numeric,jsonb)'::regprocedure
  );

  IF POSITION(v_new IN v_definition) = 0 THEN
    IF POSITION(v_old_compact IN v_definition) > 0 THEN
      v_definition := REPLACE(v_definition, v_old_compact, v_new);
    ELSIF POSITION(v_old IN v_definition) > 0 THEN
      v_definition := REPLACE(v_definition, v_old, v_new);
    ELSE
      RAISE EXCEPTION 'EXPECTED_DELIVERY_SETTINGS_BLOCK_NOT_FOUND';
    END IF;
  END IF;

  IF POSITION(v_anchor IN v_definition) > 0 THEN
    v_definition := REPLACE(v_definition, v_anchor, v_replacement);
  ELSIF POSITION(v_anchor_compact IN v_definition) > 0 THEN
    v_definition := REPLACE(v_definition, v_anchor_compact, v_replacement);
  ELSIF POSITION(
    'v_delivery_fee := private.customer_delivery_fee_for_distance(v_distance);'
    IN v_definition
  ) = 0 THEN
    RAISE EXCEPTION 'EXPECTED_DISTANCE_FEE_ANCHOR_NOT_FOUND';
  END IF;

  EXECUTE v_definition;
END;
$migration$;

DO $assertions$
BEGIN
  IF private.customer_delivery_fee_for_distance(0) <> 12
    OR private.customer_delivery_fee_for_distance(5) <> 12
    OR private.customer_delivery_fee_for_distance(5.01) <> 22
    OR private.customer_delivery_fee_for_distance(13) <> 22
    OR private.customer_delivery_fee_for_distance(13.01) <> 30
    OR private.customer_delivery_fee_for_distance(20) <> 30
    OR private.customer_delivery_fee_for_distance(20.01) <> 50 THEN
    RAISE EXCEPTION 'CUSTOMER_DELIVERY_TIER_ASSERTION_FAILED';
  END IF;

  IF private.courier_fee_for_distance(5) <> 10
    OR private.courier_fee_for_distance(5.01) <> 20
    OR private.courier_fee_for_distance(13) <> 20
    OR private.courier_fee_for_distance(13.01) <> 25 THEN
    RAISE EXCEPTION 'COURIER_COMPENSATION_ASSERTION_FAILED';
  END IF;
END;
$assertions$;
