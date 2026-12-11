-- Restore server-side automatic dispatch and make imported catalog records browse-only.
-- This migration deliberately does not enable checkout for imported catalog products.

-- Imported rows were sourced from public listing pages, not direct merchant confirmations.
UPDATE public.catalog_import_products
SET price_source_status = 'public_listing'
WHERE source_url ~ '^https?://'
  AND price_source_status = 'merchant_confirmed';

-- The catalog checkout path has no verified branch, coordinates, live delivery fee,
-- or courier order linkage. Prevent direct RPC use as well as hiding it in the UI.
REVOKE ALL ON FUNCTION public.create_catalog_order(text, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_catalog_order_status(uuid, text, text)
  FROM PUBLIC, anon, authenticated;

-- Dispatch only to an approved, online courier in the same city, with a fresh GPS heartbeat.
CREATE OR REPLACE FUNCTION private.auto_dispatch_accepted_orders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_order record;
  v_courier_id uuid;
  v_active_count integer;
  v_next_sequence integer;
  v_assigned integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(7412391, 1);

  FOR v_order IN
    SELECT o.id, o.customer_latitude, o.customer_longitude,
           b.latitude AS pickup_latitude, b.longitude AS pickup_longitude, b.city
    FROM public.orders o
    JOIN public.store_branches b ON b.id = o.branch_id
    WHERE o.status = 'accepted'
      AND o.courier_id IS NULL
      AND o.customer_latitude IS NOT NULL
      AND o.customer_longitude IS NOT NULL
      AND b.latitude IS NOT NULL
      AND b.longitude IS NOT NULL
      AND b.status = 'approved'
    ORDER BY o.created_at, o.id
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    SELECT cp.user_id, active.active_count
      INTO v_courier_id, v_active_count
    FROM public.courier_profiles cp
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS active_count
      FROM public.orders ao
      WHERE ao.courier_id = cp.user_id
        AND ao.status IN ('assigned', 'picked_up')
    ) active
    WHERE cp.is_approved = true
      AND cp.is_online = true
      AND cp.last_seen_at > now() - interval '60 seconds'
      AND cp.current_latitude IS NOT NULL
      AND cp.current_longitude IS NOT NULL
      AND lower(trim(coalesce(cp.city, ''))) = lower(trim(coalesce(v_order.city, '')))
      AND active.active_count < 3
      AND (
        active.active_count = 0
        OR EXISTS (
          SELECT 1
          FROM public.orders route_order
          JOIN public.store_branches route_branch ON route_branch.id = route_order.branch_id
          WHERE route_order.courier_id = cp.user_id
            AND route_order.status IN ('assigned', 'picked_up')
            AND lower(trim(coalesce(route_branch.city, ''))) = lower(trim(coalesce(v_order.city, '')))
            AND route_order.customer_latitude IS NOT NULL
            AND route_order.customer_longitude IS NOT NULL
            AND 6371 * acos(least(1.0, greatest(-1.0,
              sin(radians(route_order.customer_latitude)) * sin(radians(v_order.customer_latitude)) +
              cos(radians(route_order.customer_latitude)) * cos(radians(v_order.customer_latitude)) *
              cos(radians(route_order.customer_longitude - v_order.customer_longitude))
            ))) <= 4.0
        )
      )
    ORDER BY
      6371 * acos(least(1.0, greatest(-1.0,
        sin(radians(cp.current_latitude)) * sin(radians(v_order.pickup_latitude)) +
        cos(radians(cp.current_latitude)) * cos(radians(v_order.pickup_latitude)) *
        cos(radians(cp.current_longitude - v_order.pickup_longitude))
      ))) + active.active_count * 2.0,
      cp.last_seen_at DESC
    LIMIT 1;

    IF v_courier_id IS NOT NULL THEN
      SELECT coalesce(max(o.courier_route_sequence), 0) + 1
        INTO v_next_sequence
      FROM public.orders o
      WHERE o.courier_id = v_courier_id
        AND o.status IN ('assigned', 'picked_up');

      UPDATE public.orders
      SET courier_id = v_courier_id,
          status = 'assigned',
          courier_assigned_at = now(),
          courier_route_sequence = v_next_sequence
      WHERE id = v_order.id
        AND courier_id IS NULL
        AND status = 'accepted';

      IF FOUND THEN
        v_assigned := v_assigned + 1;
      END IF;
    END IF;

    v_courier_id := NULL;
  END LOOP;

  RETURN v_assigned;
END;
$function$;

-- If a courier becomes online (or recovers from a stale heartbeat), retry pending accepted orders.
CREATE OR REPLACE FUNCTION private.dispatch_after_courier_reconnect()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.is_online IS TRUE
     AND NEW.last_seen_at > now() - interval '60 seconds'
     AND (
       OLD.is_online IS DISTINCT FROM TRUE
       OR OLD.last_seen_at IS NULL
       OR OLD.last_seen_at <= now() - interval '60 seconds'
     ) THEN
    PERFORM private.auto_dispatch_accepted_orders();
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.auto_dispatch_accepted_orders()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.dispatch_after_courier_reconnect()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS courier_reconnect_dispatch_pending_orders
  ON public.courier_profiles;
CREATE TRIGGER courier_reconnect_dispatch_pending_orders
AFTER UPDATE OF is_online, last_seen_at
ON public.courier_profiles
FOR EACH ROW
EXECUTE FUNCTION private.dispatch_after_courier_reconnect();

-- The order-accepted trigger already exists and was intentionally disabled during UI work.
-- Re-enable it only now that dispatch is server-side and the catalog checkout path is blocked.
ALTER TABLE public.orders ENABLE TRIGGER orders_auto_dispatch_after_accept;

-- These public RPCs are no longer part of the manager UI; dispatch is trigger-driven.
REVOKE ALL ON FUNCTION public.admin_auto_assign_orders()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_assign_order(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
