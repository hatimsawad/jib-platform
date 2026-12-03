create or replace function public.courier_heartbeat(
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last_seen timestamptz;
  v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90
    or p_longitude not between -180 and 180 then
    raise exception 'VALID_LOCATION_REQUIRED';
  end if;
  if p_accuracy_m is not null and (p_accuracy_m < 0 or p_accuracy_m > 100000) then
    raise exception 'INVALID_LOCATION_ACCURACY';
  end if;

  select cp.last_seen_at into v_last_seen
  from public.courier_profiles cp
  where cp.user_id = v_user
    and cp.is_approved = true
    and cp.is_online = true
  for update;

  if not found then raise exception 'COURIER_NOT_ONLINE'; end if;

  update public.courier_profiles
  set current_latitude = p_latitude,
      current_longitude = p_longitude,
      last_seen_at = now()
  where user_id = v_user;

  -- The client normally reports every 20 seconds. Enforce a server-side
  -- minimum interval so a modified client cannot flood the 90-day GPS log.
  if v_last_seen is null or v_last_seen < now() - interval '15 seconds' then
    insert into public.courier_location_events(courier_id,latitude,longitude,accuracy_m)
    values (v_user,p_latitude,p_longitude,p_accuracy_m);
  end if;
end;
$$;

revoke all on function public.courier_heartbeat(double precision,double precision,double precision) from public, anon;
grant execute on function public.courier_heartbeat(double precision,double precision,double precision) to authenticated;

create or replace function public.courier_update_order_status(
  p_order_id uuid,
  p_next_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_next_status not in ('picked_up','delivered') then
    raise exception 'INVALID_COURIER_STATUS';
  end if;

  if not exists (
    select 1
    from public.courier_profiles cp
    where cp.user_id = v_user and cp.is_approved = true
  ) then
    raise exception 'COURIER_NOT_APPROVED';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and courier_id = v_user
  for update;

  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;

  if v_order.status = 'assigned' and p_next_status = 'picked_up' then
    update public.orders
    set status = 'picked_up', picked_up_at = now()
    where id = p_order_id;
  elsif v_order.status = 'picked_up' and p_next_status = 'delivered' then
    update public.orders
    set status = 'delivered', delivered_at = now(), payment_status = 'collected'
    where id = p_order_id;

    insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
    values
      (v_user,p_order_id,'delivery_fee_earned',v_order.courier_fee_mad,'مستحق التوصيل؛ لا يخصم منه مبلغ COD'),
      (v_user,p_order_id,'cod_collected',v_order.total_mad,'نقدية COD المحصلة؛ سجل مستقل عن مستحق التوصيل');
  else
    raise exception 'INVALID_ORDER_STATE_TRANSITION';
  end if;
end;
$$;

revoke all on function public.courier_update_order_status(uuid,text) from public, anon;
grant execute on function public.courier_update_order_status(uuid,text) to authenticated;
