-- DRAFT ONLY — NOT AN APPLIED MIGRATION.
-- This proposal introduces customer delivery fees of 12/22/30/50 MAD by straight-line distance.
-- It is intentionally kept outside supabase/migrations because the user has not approved
-- replacing the manager-configured fixed customer delivery fee.
-- Do not move this file into supabase/migrations or apply it without explicit approval.

-- Customer delivery pricing tiers for JIB launch. Server-side order pricing is authoritative.
create or replace function private.customer_delivery_fee_for_distance(p_distance_km numeric)
returns numeric language plpgsql immutable set search_path = ''
as $function$
begin
  if p_distance_km is null or p_distance_km < 0 then raise exception 'INVALID_DISTANCE'; end if;
  return case when p_distance_km <= 5 then 12 when p_distance_km <= 13 then 22
              when p_distance_km <= 20 then 30 else 50 end;
end;
$function$;
revoke all on function private.customer_delivery_fee_for_distance(numeric) from public,anon,authenticated,service_role;

create or replace function public.get_delivery_quote(p_branch_id uuid,p_customer_latitude double precision,p_customer_longitude double precision)
returns table(branch_id uuid,estimated_distance_km numeric,customer_delivery_fee_mad numeric,courier_fee_mad numeric)
language plpgsql security definer set search_path = ''
as $function$
declare v_branch public.store_branches%rowtype; v_distance numeric(8,2);
begin
  if p_customer_latitude is null or p_customer_longitude is null
    or p_customer_latitude not between -90 and 90 or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_DELIVERY_LOCATION_REQUIRED';
  end if;
  select b.* into v_branch from public.store_branches b join public.stores s on s.id=b.store_id
  where b.id=p_branch_id and b.status='approved' and b.is_open=true
    and public.is_branch_open_now(b.id) and s.status='approved';
  if not found then raise exception 'BRANCH_NOT_AVAILABLE'; end if;
  v_distance := round((
    6371 * 2 * asin(least(1,sqrt(
      power(sin(radians((p_customer_latitude-v_branch.latitude)/2)),2) +
      cos(radians(v_branch.latitude))*cos(radians(p_customer_latitude))*
      power(sin(radians((p_customer_longitude-v_branch.longitude)/2)),2)
    )))
  )::numeric,2);
  return query select p_branch_id,v_distance,
    private.customer_delivery_fee_for_distance(v_distance),private.courier_fee_for_distance(v_distance);
end;
$function$;
revoke all on function public.get_delivery_quote(uuid,double precision,double precision) from public;
grant execute on function public.get_delivery_quote(uuid,double precision,double precision) to anon,authenticated;

do $migration$
declare
  v_definition text;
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
  if not exists (select 1 from public.delivery_settings where singleton=true and delivery_fee_enabled=true) then
    raise exception 'DELIVERY_PRICING_NOT_CONFIGURED';
  end if;

$new$;
  v_anchor text := $anchor$  v_courier_fee := private.courier_fee_for_distance(v_distance);$anchor$;
  v_replacement text := $replacement$
  v_delivery_fee := private.customer_delivery_fee_for_distance(v_distance);
  if p_expected_delivery_fee is null or p_expected_delivery_fee<>v_delivery_fee then
    raise exception 'DELIVERY_FEE_CHANGED';
  end if;
  v_courier_fee := private.courier_fee_for_distance(v_distance);
$replacement$;
begin
  v_definition := pg_get_functiondef('public.create_order(uuid,text,double precision,double precision,numeric,jsonb)'::regprocedure);
  if position(v_old in v_definition)>0 then v_definition:=replace(v_definition,v_old,v_new);
  elsif position(v_new in v_definition)=0 then raise exception 'EXPECTED_DELIVERY_SETTINGS_BLOCK_NOT_FOUND'; end if;
  if position(v_anchor in v_definition)>0 then v_definition:=replace(v_definition,v_anchor,v_replacement);
  elsif position('v_delivery_fee := private.customer_delivery_fee_for_distance(v_distance);' in v_definition)=0 then
    raise exception 'EXPECTED_DISTANCE_FEE_ANCHOR_NOT_FOUND';
  end if;
  execute v_definition;
end;
$migration$;

do $assertions$
begin
  if private.customer_delivery_fee_for_distance(5)<>12 or private.customer_delivery_fee_for_distance(5.01)<>22
    or private.customer_delivery_fee_for_distance(13)<>22 or private.customer_delivery_fee_for_distance(13.01)<>30
    or private.customer_delivery_fee_for_distance(20)<>30 or private.customer_delivery_fee_for_distance(20.01)<>50 then
    raise exception 'CUSTOMER_DELIVERY_TIER_ASSERTION_FAILED';
  end if;
  if private.courier_fee_for_distance(5)<>10 or private.courier_fee_for_distance(5.01)<>20
    or private.courier_fee_for_distance(13)<>20 or private.courier_fee_for_distance(13.01)<>25 then
    raise exception 'COURIER_COMPENSATION_ASSERTION_FAILED';
  end if;
end;
$assertions$;
