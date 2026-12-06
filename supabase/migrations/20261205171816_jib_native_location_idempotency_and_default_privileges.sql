-- JIB: idempotent native location ingestion and least-privilege defaults.
-- Delayed native retries are historical points; they must never revive courier presence.

-- Make future objects created by postgres opt-in for Data API access.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE TABLE IF NOT EXISTS private.courier_location_event_keys (
  courier_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_id text NOT NULL,
  recorded_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (courier_id, event_id),
  CONSTRAINT courier_location_event_keys_event_id_length
    CHECK (length(event_id) BETWEEN 1 AND 200)
);

ALTER TABLE private.courier_location_event_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.courier_location_event_keys
  FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX IF NOT EXISTS courier_location_event_keys_recorded_at_idx
  ON private.courier_location_event_keys(recorded_at);

CREATE OR REPLACE FUNCTION public.courier_ingest_location(
  p_event_id text,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision,
  p_recorded_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := (SELECT auth.uid());
  v_is_approved boolean;
  v_is_online boolean;
  v_inserted_event_id text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF p_event_id IS NULL OR length(trim(p_event_id)) NOT BETWEEN 1 AND 200
     OR p_recorded_at IS NULL THEN
    RAISE EXCEPTION 'INVALID_LOCATION_EVENT';
  END IF;

  IF p_latitude IS NULL OR p_longitude IS NULL
     OR p_latitude NOT BETWEEN -90 AND 90
     OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'VALID_LOCATION_REQUIRED';
  END IF;

  IF p_accuracy_m IS NOT NULL AND
     (p_accuracy_m < 0 OR p_accuracy_m > 100000) THEN
    RAISE EXCEPTION 'INVALID_LOCATION_ACCURACY';
  END IF;

  IF p_recorded_at > now() + interval '1 minute' THEN
    RAISE EXCEPTION 'LOCATION_TIMESTAMP_IN_FUTURE';
  END IF;

  -- The server retains GPS history for 90 days. Older local points are expired
  -- successfully so a device cannot become permanently blocked by stale logs.
  IF p_recorded_at < now() - interval '90 days' THEN
    RETURN false;
  END IF;

  SELECT cp.is_approved, cp.is_online
    INTO v_is_approved, v_is_online
  FROM public.courier_profiles cp
  WHERE cp.user_id = v_user
  FOR UPDATE;

  IF NOT FOUND OR v_is_approved IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'COURIER_NOT_APPROVED';
  END IF;

  -- A recent sample is permitted only while the courier is currently online.
  -- An older sample is history-only and can never set is_online/last_seen_at.
  IF p_recorded_at >= now() - interval '60 seconds'
     AND v_is_online IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'COURIER_NOT_ONLINE';
  END IF;

  INSERT INTO private.courier_location_event_keys(courier_id, event_id, recorded_at)
  VALUES (v_user, p_event_id, p_recorded_at)
  ON CONFLICT (courier_id, event_id) DO NOTHING
  RETURNING event_id INTO v_inserted_event_id;

  IF v_inserted_event_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.courier_location_events(
    courier_id, latitude, longitude, accuracy_m, recorded_at
  )
  VALUES (v_user, p_latitude, p_longitude, p_accuracy_m, p_recorded_at);

  IF p_recorded_at >= now() - interval '60 seconds' THEN
    UPDATE public.courier_profiles
    SET current_latitude = p_latitude,
        current_longitude = p_longitude,
        last_seen_at = GREATEST(COALESCE(last_seen_at, p_recorded_at), p_recorded_at)
    WHERE user_id = v_user;

    INSERT INTO public.order_live_locations AS current_live(
      order_id, courier_id, latitude, longitude, accuracy_m, updated_at
    )
    SELECT o.id, v_user, p_latitude, p_longitude, p_accuracy_m, p_recorded_at
    FROM public.orders o
    WHERE o.courier_id = v_user AND o.status IN ('assigned', 'picked_up')
    ON CONFLICT (order_id) DO UPDATE SET
      courier_id = EXCLUDED.courier_id,
      latitude = EXCLUDED.latitude,
      longitude = EXCLUDED.longitude,
      accuracy_m = EXCLUDED.accuracy_m,
      updated_at = EXCLUDED.updated_at
    WHERE current_live.updated_at <= EXCLUDED.updated_at;
  END IF;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.courier_ingest_location(text, double precision, double precision, double precision, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.courier_ingest_location(text, double precision, double precision, double precision, timestamptz)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.purge_old_location_events()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_deleted bigint;
  v_keys_deleted bigint;
BEGIN
  DELETE FROM public.courier_location_events
  WHERE recorded_at < now() - interval '90 days';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  DELETE FROM private.courier_location_event_keys
  WHERE recorded_at < now() - interval '90 days';
  GET DIAGNOSTICS v_keys_deleted = ROW_COUNT;

  RETURN v_deleted + v_keys_deleted;
END;
$function$;
