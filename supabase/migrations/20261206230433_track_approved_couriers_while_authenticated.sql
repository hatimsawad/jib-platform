create or replace function public.courier_heartbeat(
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_last_seen timestamptz;
  v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  if p_accuracy_m is not null and (p_accuracy_m < 0 or p_accuracy_m > 100000) then
    raise exception 'INVALID_LOCATION_ACCURACY';
  end if;
  select cp.last_seen_at into v_last_seen
  from public.courier_profiles cp
  where cp.user_id=v_user and cp.is_approved=true
  for update;
  if not found then raise exception 'COURIER_NOT_APPROVED'; end if;
  update public.courier_profiles
  set current_latitude=p_latitude,current_longitude=p_longitude,last_seen_at=now()
  where user_id=v_user;
  insert into public.order_live_locations(order_id,courier_id,latitude,longitude,accuracy_m,updated_at)
  select o.id,v_user,p_latitude,p_longitude,p_accuracy_m,now()
  from public.orders o
  where o.courier_id=v_user and o.status in ('assigned','picked_up')
  on conflict(order_id) do update set
    courier_id=excluded.courier_id,latitude=excluded.latitude,
    longitude=excluded.longitude,accuracy_m=excluded.accuracy_m,updated_at=now();
  if v_last_seen is null or v_last_seen < now()-interval '15 seconds' then
    insert into public.courier_location_events(courier_id,latitude,longitude,accuracy_m)
    values(v_user,p_latitude,p_longitude,p_accuracy_m);
  end if;
end;
$function$;

create or replace function public.courier_ingest_location(
  p_event_id text,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision,
  p_recorded_at timestamp with time zone
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_is_approved boolean;
  v_inserted_event_id text;
  v_live_at timestamptz;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_event_id is null or length(trim(p_event_id)) not between 1 and 200 or p_recorded_at is null then
    raise exception 'INVALID_LOCATION_EVENT';
  end if;
  if p_latitude is null or p_longitude is null
     or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  if p_accuracy_m is not null and (p_accuracy_m < 0 or p_accuracy_m > 100000) then
    raise exception 'INVALID_LOCATION_ACCURACY';
  end if;
  if p_recorded_at > now() + interval '1 minute' then
    raise exception 'LOCATION_TIMESTAMP_IN_FUTURE';
  end if;
  if p_recorded_at < now() - interval '90 days' then
    return false;
  end if;
  select cp.is_approved into v_is_approved
  from public.courier_profiles cp
  where cp.user_id=v_user
  for update;
  if not found or v_is_approved is distinct from true then
    raise exception 'COURIER_NOT_APPROVED';
  end if;
  insert into private.courier_location_event_keys(courier_id,event_id,recorded_at)
  values(v_user,p_event_id,p_recorded_at)
  on conflict(courier_id,event_id) do nothing
  returning event_id into v_inserted_event_id;
  if v_inserted_event_id is null then return false; end if;
  insert into public.courier_location_events(courier_id,latitude,longitude,accuracy_m,recorded_at)
  values(v_user,p_latitude,p_longitude,p_accuracy_m,p_recorded_at);
  if p_recorded_at >= now()-interval '60 seconds' then
    v_live_at:=least(p_recorded_at,now());
    update public.courier_profiles
    set current_latitude=p_latitude,current_longitude=p_longitude,
        last_seen_at=greatest(coalesce(last_seen_at,v_live_at),v_live_at)
    where user_id=v_user;
    insert into public.order_live_locations as current_live(
      order_id,courier_id,latitude,longitude,accuracy_m,updated_at
    )
    select o.id,v_user,p_latitude,p_longitude,p_accuracy_m,v_live_at
    from public.orders o
    where o.courier_id=v_user and o.status in ('assigned','picked_up')
    on conflict(order_id) do update set
      courier_id=excluded.courier_id,latitude=excluded.latitude,
      longitude=excluded.longitude,accuracy_m=excluded.accuracy_m,updated_at=excluded.updated_at
    where current_live.updated_at<=excluded.updated_at;
  end if;
  return true;
end;
$function$;
