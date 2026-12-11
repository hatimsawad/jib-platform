-- Private, append-only audit trail for JIB Manager mutations.
-- The event payload is deliberately allowlisted and excludes customer PII,
-- delivery addresses/coordinates, courier GPS, and KYC document paths.
CREATE TABLE private.jib_admin_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('insert','update','delete')),
  before_state jsonb,
  after_state jsonb
);

ALTER TABLE private.jib_admin_audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.jib_admin_audit_events FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE private.jib_admin_audit_events_id_seq FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.jib_admin_audit_state(
  p_table_name text,
  p_row jsonb
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  SELECT CASE p_table_name
    WHEN 'stores' THEN jsonb_strip_nulls(jsonb_build_object(
      'name',p_row->'name','category',p_row->'category','city',p_row->'city','status',p_row->'status'
    ))
    WHEN 'store_branches' THEN jsonb_strip_nulls(jsonb_build_object(
      'name',p_row->'name','status',p_row->'status','is_open',p_row->'is_open',
      'hours_mode',p_row->'hours_mode','timezone',p_row->'timezone',
      'availability_override',p_row->'availability_override','opening_hours',p_row->'opening_hours'
    ))
    WHEN 'products' THEN jsonb_strip_nulls(jsonb_build_object(
      'name',p_row->'name','status',p_row->'status','is_available',p_row->'is_available',
      'price_mad',p_row->'price_mad','image_rights_status',p_row->'image_rights_status'
    ))
    WHEN 'catalog_import_stores' THEN jsonb_strip_nulls(jsonb_build_object(
      'store_name',p_row->'store_name','approval_status',p_row->'approval_status',
      'partnership_status',p_row->'partnership_status','coverage_status',p_row->'coverage_status'
    ))
    WHEN 'catalog_import_products' THEN jsonb_strip_nulls(jsonb_build_object(
      'product_name',p_row->'product_name','approval_status',p_row->'approval_status',
      'jib_price_mad',p_row->'jib_price_mad','price_source_status',p_row->'price_source_status',
      'image_rights_status',p_row->'image_rights_status'
    ))
    WHEN 'courier_profiles' THEN jsonb_strip_nulls(jsonb_build_object(
      'kyc_status',p_row->'kyc_status','is_approved',p_row->'is_approved',
      'is_online',p_row->'is_online','city',p_row->'city','vehicle_type',p_row->'vehicle_type'
    ))
    WHEN 'delivery_settings' THEN jsonb_strip_nulls(jsonb_build_object(
      'delivery_fee_enabled',p_row->'delivery_fee_enabled'
    ))
    WHEN 'orders' THEN jsonb_strip_nulls(jsonb_build_object(
      'status',p_row->'status','payment_status',p_row->'payment_status',
      'courier_id',p_row->'courier_id','total_mad',p_row->'total_mad'
    ))
    WHEN 'courier_settlements' THEN jsonb_strip_nulls(jsonb_build_object(
      'courier_id',p_row->'courier_id','period_start',p_row->'period_start',
      'period_end',p_row->'period_end','delivery_earnings_mad',p_row->'delivery_earnings_mad',
      'status',p_row->'status','paid_at',p_row->'paid_at'
    ))
    WHEN 'courier_wallet_ledger' THEN jsonb_strip_nulls(jsonb_build_object(
      'courier_id',p_row->'courier_id','order_id',p_row->'order_id',
      'entry_type',p_row->'entry_type','amount_mad',p_row->'amount_mad'
    ))
    ELSE '{}'::jsonb
  END;
$function$;

REVOKE ALL ON FUNCTION private.jib_admin_audit_state(text,jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.capture_jib_admin_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_id uuid := (select auth.uid());
  v_entity_id text;
  v_before jsonb;
  v_after jsonb;
  v_action text := lower(TG_OP);
BEGIN
  IF v_actor_id IS NULL OR NOT coalesce(private.is_admin(),false) THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_after := private.jib_admin_audit_state(TG_TABLE_NAME,to_jsonb(NEW));
    v_entity_id := coalesce(to_jsonb(NEW)->>'id',to_jsonb(NEW)->>'user_id','unknown');
  ELSIF TG_OP = 'UPDATE' THEN
    v_before := private.jib_admin_audit_state(TG_TABLE_NAME,to_jsonb(OLD));
    v_after := private.jib_admin_audit_state(TG_TABLE_NAME,to_jsonb(NEW));
    v_entity_id := coalesce(to_jsonb(NEW)->>'id',to_jsonb(NEW)->>'user_id','unknown');
    IF v_before IS NOT DISTINCT FROM v_after THEN
      RETURN NULL;
    END IF;
  ELSE
    v_before := private.jib_admin_audit_state(TG_TABLE_NAME,to_jsonb(OLD));
    v_entity_id := coalesce(to_jsonb(OLD)->>'id',to_jsonb(OLD)->>'user_id','unknown');
  END IF;

  INSERT INTO private.jib_admin_audit_events(
    actor_id,entity_type,entity_id,action,before_state,after_state
  )
  VALUES(v_actor_id,TG_TABLE_NAME,v_entity_id,v_action,v_before,v_after);

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION private.capture_jib_admin_audit_event()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS jib_admin_audit_stores ON public.stores;
CREATE TRIGGER jib_admin_audit_stores
AFTER INSERT OR UPDATE OR DELETE ON public.stores
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

DROP TRIGGER IF EXISTS jib_admin_audit_store_branches ON public.store_branches;
CREATE TRIGGER jib_admin_audit_store_branches
AFTER INSERT OR UPDATE OR DELETE ON public.store_branches
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

DROP TRIGGER IF EXISTS jib_admin_audit_products ON public.products;
CREATE TRIGGER jib_admin_audit_products
AFTER INSERT OR UPDATE OR DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

DROP TRIGGER IF EXISTS jib_admin_audit_catalog_import_stores ON public.catalog_import_stores;
CREATE TRIGGER jib_admin_audit_catalog_import_stores
AFTER INSERT OR UPDATE OR DELETE ON public.catalog_import_stores
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

DROP TRIGGER IF EXISTS jib_admin_audit_catalog_import_products ON public.catalog_import_products;
CREATE TRIGGER jib_admin_audit_catalog_import_products
AFTER INSERT OR UPDATE OR DELETE ON public.catalog_import_products
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

DROP TRIGGER IF EXISTS jib_admin_audit_courier_profiles ON public.courier_profiles;
CREATE TRIGGER jib_admin_audit_courier_profiles
AFTER INSERT OR UPDATE OR DELETE ON public.courier_profiles
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

DROP TRIGGER IF EXISTS jib_admin_audit_delivery_settings ON public.delivery_settings;
CREATE TRIGGER jib_admin_audit_delivery_settings
AFTER INSERT OR UPDATE OR DELETE ON public.delivery_settings
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

DROP TRIGGER IF EXISTS jib_admin_audit_orders ON public.orders;
CREATE TRIGGER jib_admin_audit_orders
AFTER INSERT OR UPDATE OR DELETE ON public.orders
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

DROP TRIGGER IF EXISTS jib_admin_audit_courier_settlements ON public.courier_settlements;
CREATE TRIGGER jib_admin_audit_courier_settlements
AFTER INSERT OR UPDATE OR DELETE ON public.courier_settlements
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

DROP TRIGGER IF EXISTS jib_admin_audit_courier_wallet_ledger ON public.courier_wallet_ledger;
CREATE TRIGGER jib_admin_audit_courier_wallet_ledger
AFTER INSERT OR UPDATE OR DELETE ON public.courier_wallet_ledger
FOR EACH ROW EXECUTE FUNCTION private.capture_jib_admin_audit_event();

CREATE OR REPLACE FUNCTION public.admin_list_audit_events(p_limit integer DEFAULT 50)
RETURNS TABLE(
  id bigint,
  created_at timestamptz,
  actor_id uuid,
  entity_type text,
  entity_id text,
  action text,
  before_state jsonb,
  after_state jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT coalesce(private.is_admin(),false) THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'INVALID_AUDIT_LIMIT';
  END IF;

  RETURN QUERY
  SELECT e.id,e.created_at,e.actor_id,e.entity_type,e.entity_id,e.action,e.before_state,e.after_state
  FROM private.jib_admin_audit_events e
  ORDER BY e.created_at DESC,e.id DESC
  LIMIT p_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_list_audit_events(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_audit_events(integer) TO authenticated;
