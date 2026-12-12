-- Enforce the JIB customer minimum purchase on the server.
-- Product subtotal only: delivery fees are excluded. Exact 69.00 MAD is valid.
-- Deferred checks allow the trusted order RPCs to insert a draft row, insert
-- immutable item snapshots, and write the final subtotal in one transaction.

BEGIN;

CREATE OR REPLACE FUNCTION private.enforce_jib_minimum_order_subtotal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_order_id uuid := NEW.id;
  v_subtotal numeric(10,2);
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    SELECT o.subtotal_mad INTO v_subtotal
    FROM public.orders AS o
    WHERE o.id = v_order_id;
  ELSIF TG_TABLE_NAME = 'catalog_orders' THEN
    SELECT o.subtotal_mad INTO v_subtotal
    FROM public.catalog_orders AS o
    WHERE o.id = v_order_id;
  ELSE
    RAISE EXCEPTION 'UNSUPPORTED_ORDER_TABLE';
  END IF;

  IF v_subtotal IS NULL OR v_subtotal < 69.00 THEN
    RAISE EXCEPTION 'MINIMUM_ORDER_AMOUNT_NOT_MET'
      USING ERRCODE = '23514',
            DETAIL = 'The product subtotal must be at least 69.00 MAD; delivery fees are excluded.';
  END IF;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION private.enforce_jib_minimum_order_subtotal()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS orders_minimum_subtotal_69 ON public.orders;
CREATE CONSTRAINT TRIGGER orders_minimum_subtotal_69
AFTER INSERT OR UPDATE OF subtotal_mad ON public.orders
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION private.enforce_jib_minimum_order_subtotal();

DROP TRIGGER IF EXISTS catalog_orders_minimum_subtotal_69 ON public.catalog_orders;
CREATE CONSTRAINT TRIGGER catalog_orders_minimum_subtotal_69
AFTER INSERT OR UPDATE OF subtotal_mad ON public.catalog_orders
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION private.enforce_jib_minimum_order_subtotal();

COMMENT ON FUNCTION private.enforce_jib_minimum_order_subtotal() IS
  'Rejects JIB customer orders with product subtotal below 69.00 MAD. Delivery fees are excluded.';

COMMIT;
