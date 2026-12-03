create or replace function public.courier_set_online(
  p_online boolean,
  p_latitude double precision,
  p_longitude double precision
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_city text;
  v_was_online boolean;
  v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;

  if p_online and (
    p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90
    or p_longitude not between -180 and 180
  ) then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;

  select cp.city,cp.is_online
  into v_city,v_was_online
  from public.courier_profiles cp
  where cp.user_id=v_user and cp.is_approved=true
  for update;

  if not found then raise exception 'COURIER_NOT_APPROVED'; end if;

  if p_online then
    if v_was_online then raise exception 'COURIER_ALREADY_ONLINE'; end if;
    update public.courier_profiles
    set is_online=true,current_latitude=p_latitude,current_longitude=p_longitude,last_seen_at=now()
    where user_id=v_user;

    insert into public.courier_location_events(courier_id,latitude,longitude)
    values(v_user,p_latitude,p_longitude);

    perform private.auto_dispatch_city(v_city);
  else
    update public.courier_profiles
    set is_online=false,current_latitude=null,current_longitude=null,last_seen_at=null
    where user_id=v_user;
  end if;
end;
$$;

revoke all on function public.courier_set_online(boolean,double precision,double precision) from public,anon;
grant execute on function public.courier_set_online(boolean,double precision,double precision) to authenticated;
