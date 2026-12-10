
create or replace function public.merchant_accept_order(p_order_id uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;

  perform 1
  from public.orders o
  where o.id=p_order_id
    and private.is_store_member(o.store_id)
    and o.status='placed'
  for update;

  if not found then raise exception 'ORDER_NOT_AVAILABLE_TO_MERCHANT'; end if;

  update public.orders
  set status='accepted', merchant_accepted_at=now()
  where id=p_order_id and status='placed';

  return (select status from public.orders where id=p_order_id);
end;
$function$;

create or replace function public.courier_set_online(
  p_online boolean,
  p_latitude double precision,
  p_longitude double precision
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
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

  select cp.is_online
  into v_was_online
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
  else
    if exists (
      select 1 from public.orders o
      where o.courier_id=v_user and o.status in ('assigned','picked_up')
    ) then
      raise exception 'COURIER_HAS_ACTIVE_ORDERS';
    end if;
    update public.courier_profiles
    set is_online=false,current_latitude=null,current_longitude=null,last_seen_at=null
    where user_id=v_user;
  end if;
end;
$function$;

create or replace function public.admin_assign_order(
  p_order_id uuid,
  p_courier_id uuid
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_order_status text;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_order_id is null or p_courier_id is null then raise exception 'INVALID_ASSIGNMENT'; end if;

  perform 1
  from public.courier_profiles cp
  where cp.user_id=p_courier_id
    and cp.is_approved=true
    and cp.is_online=true
    and cp.last_seen_at > now()-interval '60 seconds'
    and cp.current_latitude is not null
    and cp.current_longitude is not null
  for update;

  if not found then raise exception 'COURIER_NOT_ONLINE_OR_LOCATION_STALE'; end if;

  if exists (
    select 1 from public.orders active
    where active.courier_id=p_courier_id
      and active.status in ('assigned','picked_up')
  ) then
    raise exception 'COURIER_HAS_ACTIVE_ORDERS';
  end if;

  select o.status into v_order_status
  from public.orders o
  where o.id=p_order_id and o.courier_id is null
  for update;

  if not found or v_order_status <> 'accepted' then
    raise exception 'ORDER_NOT_WAITING_FOR_MANUAL_ASSIGNMENT';
  end if;

  update public.orders
  set courier_id=p_courier_id,status='assigned',courier_assigned_at=now()
  where id=p_order_id and courier_id is null and status='accepted';

  if not found then raise exception 'ORDER_NOT_WAITING_FOR_MANUAL_ASSIGNMENT'; end if;
end;
$function$;

revoke all on function public.admin_assign_order(uuid,uuid) from public, anon;
grant execute on function public.admin_assign_order(uuid,uuid) to authenticated;

create or replace function private.prune_courier_location_events()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  delete from public.courier_location_events
  where recorded_at < now()-interval '90 days';
  return new;
end;
$function$;

revoke all on function private.prune_courier_location_events() from public, anon, authenticated;

drop trigger if exists courier_location_events_prune_90_days on public.courier_location_events;
create trigger courier_location_events_prune_90_days
after insert on public.courier_location_events
for each statement
execute function private.prune_courier_location_events();
