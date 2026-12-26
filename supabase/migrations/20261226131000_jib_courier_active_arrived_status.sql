-- A courier who has arrived at a branch still has an active order and cannot claim another.
CREATE OR REPLACE FUNCTION public.claim_available_courier_order(p_order_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_courier public.courier_profiles%rowtype;
  v_order public.orders%rowtype;
  v_deadline integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;

  select * into v_courier
  from public.courier_profiles cp
  where cp.user_id=v_user
    and cp.is_approved=true
    and cp.is_online=true
    and cp.last_seen_at > now()-interval '60 seconds'
    and cp.current_latitude is not null
    and cp.current_longitude is not null
  for update;

  if not found then raise exception 'COURIER_NOT_ONLINE_OR_APPROVED'; end if;

  if exists(
    select 1 from public.orders active
    where active.courier_id=v_user
      and active.status in ('assigned','arrived_at_store','picked_up','shopping','paid_at_cashier','en_route','awaiting_customer_decision')
  ) then raise exception 'COURIER_HAS_ACTIVE_ORDER'; end if;

  select o.* into v_order
  from public.orders o
  join public.store_branches b on b.id=o.branch_id
  where o.id=p_order_id
    and o.courier_id is null
    and o.status='placed'
    and o.fulfillment_mode_snapshot='courier_purchase'
    and b.status='approved'
    and b.is_open=true
    and lower(trim(coalesce(b.city,'')))=lower(trim(coalesce(v_courier.city,'')))
    and o.last_unaccepted_courier_id is distinct from v_user
  for update of o skip locked;

  if not found then raise exception 'ORDER_NO_LONGER_AVAILABLE'; end if;

  select coalesce(ds.courier_acceptance_deadline_seconds,60)
    into v_deadline from public.delivery_settings ds where ds.singleton=true;
  v_deadline:=coalesce(v_deadline,60);

  update public.orders
  set courier_id=v_user,
      status='assigned',
      courier_assigned_at=now(),
      courier_accepted_at=null,
      courier_acceptance_deadline_at=now()+make_interval(secs=>v_deadline),
      courier_dispatch_attempts=courier_dispatch_attempts+1
  where id=p_order_id
    and courier_id is null
    and status='placed';

  if not found then raise exception 'ORDER_NO_LONGER_AVAILABLE'; end if;

  insert into public.notifications(user_id,order_id,notification_type,title,body)
  values(v_user,p_order_id,'courier_order_assigned','طلب توصيل جديد','تم استلام الطلب من قائمة الانتظار. أكّد استلامه خلال المهلة المحددة.');

  return p_order_id;
end;
$function$;
CREATE OR REPLACE FUNCTION private.auto_dispatch_city(p_city text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order record;
  v_courier uuid;
  v_count integer := 0;
  v_deadline_seconds integer;
begin
  select coalesce(ds.courier_acceptance_deadline_seconds,60)
    into v_deadline_seconds
  from public.delivery_settings ds
  where ds.singleton=true;
  v_deadline_seconds := coalesce(v_deadline_seconds,60);

  for v_order in
    select o.id,o.branch_id,b.latitude,b.longitude,s.fulfillment_mode,
           o.fulfillment_mode_snapshot,o.status,o.last_unaccepted_courier_id
    from public.orders o
    join public.store_branches b on b.id=o.branch_id
    join public.stores s on s.id=o.store_id
    where b.city=p_city
      and o.courier_id is null
      and (
        (o.fulfillment_mode_snapshot='courier_purchase' and o.status='placed')
        or (o.fulfillment_mode_snapshot='merchant_accept' and o.status='accepted')
      )
    order by o.created_at
    for update of o skip locked
  loop
    v_courier := null;

    select cp.user_id into v_courier
    from public.courier_profiles cp
    where cp.city=p_city
      and cp.is_approved=true
      and cp.is_online=true
      and cp.last_seen_at > now()-interval '60 seconds'
      and cp.current_latitude is not null
      and cp.current_longitude is not null
      and cp.user_id is distinct from v_order.last_unaccepted_courier_id
      and not exists (
        select 1
        from public.orders active
        where active.courier_id=cp.user_id
          and active.status in (
            'assigned','arrived_at_store','picked_up','shopping','paid_at_cashier',
            'en_route','awaiting_customer_decision'
          )
      )
    order by
      (6371 * 2 * asin(least(1,sqrt(
        power(sin(radians((cp.current_latitude-v_order.latitude)/2)),2) +
        cos(radians(v_order.latitude))*cos(radians(cp.current_latitude))*
        power(sin(radians((cp.current_longitude-v_order.longitude)/2)),2)
      )))) asc
    limit 1
    for update of cp skip locked;

    if v_courier is not null then
      update public.orders
      set courier_id=v_courier,
          status='assigned',
          courier_assigned_at=now(),
          courier_accepted_at=null,
          courier_acceptance_deadline_at=now()+make_interval(secs=>v_deadline_seconds),
          courier_dispatch_attempts=courier_dispatch_attempts+1
      where id=v_order.id
        and courier_id is null
        and (
          (v_order.fulfillment_mode_snapshot='courier_purchase' and status='placed')
          or (v_order.fulfillment_mode_snapshot='merchant_accept' and status='accepted')
        );

      if found then
        insert into public.notifications(user_id,order_id,notification_type,title,body)
        values(
          v_courier,
          v_order.id,
          'courier_order_assigned',
          'طلب توصيل جديد',
          'تم إسناد طلب جديد إليك. أكّد استلامه قبل انتهاء المهلة.'
        );
        v_count:=v_count+1;
      end if;
    end if;
  end loop;

  return v_count;
end;
$function$;
