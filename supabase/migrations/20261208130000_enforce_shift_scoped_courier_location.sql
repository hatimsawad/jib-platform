-- Enforce the user's approved rule: courier GPS runs only during an active shift.
-- The browser client, native background endpoint, and server RPCs must agree.
CREATE OR REPLACE FUNCTION public.courier_heartbeat(
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_last_seen timestamptz;
  v_is_online boolean;
  v_user uuid := (select auth.uid());
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF p_latitude IS NULL OR p_longitude IS NULL
    OR p_latitude NOT BETWEEN -90 AND 90
    OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'VALID_LOCATION_REQUIRED';
  END IF;

  IF p_accuracy_m IS NOT NULL AND (p_accuracy_m < 0 OR p_accuracy_m > 100000) THEN
    RAISE EXCEPTION 'INVALID_LOCATION_ACCURACY';
  END IF;

  SELECT cp.last_seen_at, cp.is_online
  INTO v_last_seen, v_is_online
  FROM public.courier_profiles cp
  WHERE cp.user_id = v_user
    AND cp.is_approved = TRUE
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COURIER_NOT_APPROVED';
  END IF;

  IF v_is_online IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'COURIER_NOT_ONLINE';
  END IF;

  UPDATE public.courier_profiles
  SET current_latitude = p_latitude,
      current_longitude = p_longitude,
      last_seen_at = now()
  WHERE user_id = v_user
    AND is_approved = TRUE
    AND is_online = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COURIER_NOT_ONLINE';
  END IF;

  INSERT INTO public.order_live_locations(
    order_id,courier_id,latitude,longitude,accuracy_m,updated_at
  )
  SELECT o.id,v_user,p_latitude,p_longitude,p_accuracy_m,now()
  FROM public.orders o
  WHERE o.courier_id = v_user
    AND o.status IN ('assigned','picked_up')
  ON CONFLICT(order_id) DO UPDATE SET
    courier_id = excluded.courier_id,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    accuracy_m = excluded.accuracy_m,
    updated_at = now();

  IF v_last_seen IS NULL OR v_last_seen < now() - interval '15 seconds' THEN
    INSERT INTO public.courier_location_events(courier_id,latitude,longitude,accuracy_m)
    VALUES(v_user,p_latitude,p_longitude,p_accuracy_m);
  END IF;
END;
$function$;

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
  v_user uuid := (select auth.uid());
  v_is_approved boolean;
  v_is_online boolean;
  v_inserted_event_id text;
  v_live_at timestamptz;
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

  IF p_accuracy_m IS NOT NULL AND (p_accuracy_m < 0 OR p_accuracy_m > 100000) THEN
    RAISE EXCEPTION 'INVALID_LOCATION_ACCURACY';
  END IF;

  IF p_recorded_at > now() + interval '1 minute' THEN
    RAISE EXCEPTION 'LOCATION_TIMESTAMP_IN_FUTURE';
  END IF;

  SELECT cp.is_approved, cp.is_online
  INTO v_is_approved, v_is_online
  FROM public.courier_profiles cp
  WHERE cp.user_id = v_user
  FOR UPDATE;

  IF NOT FOUND OR v_is_approved IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'COURIER_NOT_APPROVED';
  END IF;

  IF v_is_online IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'COURIER_NOT_ONLINE';
  END IF;

  IF p_recorded_at < now() - interval '90 days' THEN
    RETURN FALSE;
  END IF;

  INSERT INTO private.courier_location_event_keys(courier_id,event_id,recorded_at)
  VALUES(v_user,p_event_id,p_recorded_at)
  ON CONFLICT(courier_id,event_id) DO NOTHING
  RETURNING event_id INTO v_inserted_event_id;

  IF v_inserted_event_id IS NULL THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.courier_location_events(courier_id,latitude,longitude,accuracy_m,recorded_at)
  VALUES(v_user,p_latitude,p_longitude,p_accuracy_m,p_recorded_at);

  IF p_recorded_at >= now() - interval '60 seconds' THEN
    v_live_at := least(p_recorded_at,now());

    UPDATE public.courier_profiles
    SET current_latitude = p_latitude,
        current_longitude = p_longitude,
        last_seen_at = greatest(coalesce(last_seen_at,v_live_at),v_live_at)
    WHERE user_id = v_user
      AND is_approved = TRUE
      AND is_online = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'COURIER_NOT_ONLINE';
    END IF;

    INSERT INTO public.order_live_locations AS current_live(
      order_id,courier_id,latitude,longitude,accuracy_m,updated_at
    )
    SELECT o.id,v_user,p_latitude,p_longitude,p_accuracy_m,v_live_at
    FROM public.orders o
    WHERE o.courier_id = v_user
      AND o.status IN ('assigned','picked_up')
    ON CONFLICT(order_id) DO UPDATE SET
      courier_id = excluded.courier_id,
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      accuracy_m = excluded.accuracy_m,
      updated_at = excluded.updated_at
    WHERE current_live.updated_at <= excluded.updated_at;
  END IF;

  RETURN TRUE;
END;
$function$;
