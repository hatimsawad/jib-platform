create or replace function private.courier_fee_for_distance(p_distance_km numeric)
returns numeric
language plpgsql
immutable
set search_path = ''
as $function$
begin
  if p_distance_km is null or p_distance_km < 0 then
    raise exception 'INVALID_DISTANCE';
  end if;
  return case
    when p_distance_km <= 5 then 10
    when p_distance_km <= 13 then 20
    else 25
  end;
end;
$function$;

revoke all on function private.courier_fee_for_distance(numeric) from public, anon, authenticated, service_role;

do $migration$
declare
  v_definition text;
  v_old text := $old$
  v_courier_fee := case
    when v_distance <= 6 then 10
    when v_distance <= 11 then 20
    when v_distance <= 15 then 25
    else 30
  end;
$old$;
  v_new text := $new$
  v_courier_fee := private.courier_fee_for_distance(v_distance);
$new$;
begin
  v_definition := pg_get_functiondef('public.create_order(uuid,text,double precision,double precision,numeric,jsonb)'::regprocedure);
  if position(v_old in v_definition) = 0 then
    raise exception 'EXPECTED_COURIER_FEE_BANDS_NOT_FOUND';
  end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;
