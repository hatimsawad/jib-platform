-- Atomic courier assignment, explicit acceptance, public courier pool, and timeout reassignment.
-- All operations are scoped to the isolated jib-test project while working on feat/jib-launch.

alter table public.orders
  add column if not exists courier_accepted_at timestamptz,
  add column if not exists courier_acceptance_deadline_at timestamptz,
  add column if not exists courier_dispatch_attempts integer not null default 0,
  add column if not exists last_unaccepted_courier_id uuid;

create index if not exists orders_unaccepted_assignment_deadline_idx
  on public.orders(courier_acceptance_deadline_at)
  where status='assigned' and courier_accepted_at is null;

create or replace function private.auto_dispatch_city(p_city text)
returns integer
language plpgsql
security definer
set search_path = ''
as $dispatch$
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
            'assigned','picked_up','shopping','paid_at_cashier',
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
$dispatch$;

revoke all on function private.auto_dispatch_city(text) from public,anon,authenticated;

create or replace function public.courier_accept_assigned_order(p_order_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $accept$
declare
  v_user uuid := (select auth.uid());
  v_order public.orders%rowtype;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;

  perform 1
  from public.courier_profiles cp
  where cp.user_id=v_user
    and cp.is_approved=true
    and cp.is_online=true
    and cp.last_seen_at > now()-interval '60 seconds'
  for update;

  if not found then raise exception 'COURIER_NOT_ONLINE_OR_APPROVED'; end if;

  select * into v_order
  from public.orders o
  where o.id=p_order_id
    and o.courier_id=v_user
    and o.status='assigned'
    and o.courier_accepted_at is null
  for update;

  if not found then raise exception 'ORDER_NOT_WAITING_FOR_YOUR_ACCEPTANCE'; end if;
  if v_order.courier_acceptance_deadline_at is not null
     and v_order.courier_acceptance_deadline_at < now() then
    raise exception 'COURIER_ACCEPTANCE_DEADLINE_EXPIRED';
  end if;

  update public.orders
  set courier_accepted_at=now(),
      courier_acceptance_deadline_at=null,
      status=case when fulfillment_mode_snapshot='courier_purchase' then 'shopping' else 'assigned' end
  where id=p_order_id
    and courier_id=v_user
    and status='assigned'
    and courier_accepted_at is null;

  if not found then raise exception 'ORDER_NO_LONGER_ASSIGNED'; end if;

  insert into public.notifications(user_id,order_id,notification_type,title,body)
  select o.customer_id,o.id,'courier_accepted','تم تأكيد المندوب','أكد المندوب استلام طلبك ويبدأ تنفيذه.'
  from public.orders o where o.id=p_order_id;

  return case when v_order.fulfillment_mode_snapshot='courier_purchase' then 'shopping' else 'assigned' end;
end;
$accept$;

revoke all on function public.courier_accept_assigned_order(uuid) from public,anon;
grant execute on function public.courier_accept_assigned_order(uuid) to authenticated;

create or replace function public.get_available_courier_orders()
returns table(
  order_id uuid,
  store_name text,
  branch_name text,
  branch_address text,
  distance_to_branch_km numeric,
  estimated_distance_km numeric,
  courier_fee_mad numeric,
  total_mad numeric,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $pool$
declare
  v_courier public.courier_profiles%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;

  select * into v_courier
  from public.courier_profiles cp
  where cp.user_id=(select auth.uid())
    and cp.is_approved=true
    and cp.is_online=true
    and cp.last_seen_at > now()-interval '60 seconds'
    and cp.current_latitude is not null
    and cp.current_longitude is not null;

  if not found then raise exception 'COURIER_NOT_ONLINE_OR_APPROVED'; end if;

  return query
  select
    o.id,
    s.name,
    b.name,
    b.address,
    round((
      6371*2*asin(least(1,sqrt(
        power(sin(radians((v_courier.current_latitude-b.latitude)/2)),2)+
        cos(radians(b.latitude))*cos(radians(v_courier.current_latitude))*
        power(sin(radians((v_courier.current_longitude-b.longitude)/2)),2)
      )))
    )::numeric,2),
    o.estimated_distance_km,
    o.courier_fee_mad,
    o.total_mad,
    o.created_at
  from public.orders o
  join public.stores s on s.id=o.store_id
  join public.store_branches b on b.id=o.branch_id
  where o.status='placed'
    and o.courier_id is null
    and o.fulfillment_mode_snapshot='courier_purchase'
    and b.status='approved'
    and b.is_open=true
    and lower(trim(coalesce(b.city,'')))=lower(trim(coalesce(v_courier.city,'')))
    and o.last_unaccepted_courier_id is distinct from v_courier.user_id
  order by o.created_at
  limit 50;
end;
$pool$;

revoke all on function public.get_available_courier_orders() from public,anon;
grant execute on function public.get_available_courier_orders() to authenticated;

create or replace function public.claim_available_courier_order(p_order_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $claim$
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
      and active.status in ('assigned','picked_up','shopping','paid_at_cashier','en_route','awaiting_customer_decision')
  ) then raise exception 'COURIER_HAS_ACTIVE_ORDER'; end if;

  select * into v_order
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
$claim$;

revoke all on function public.claim_available_courier_order(uuid) from public,anon;
grant execute on function public.claim_available_courier_order(uuid) to authenticated;

create or replace function private.reassign_expired_courier_assignments()
returns integer
language plpgsql
security definer
set search_path = ''
as $expire$
declare
  v_expired record;
  v_count integer:=0;
begin
  for v_expired in
    select o.id,o.courier_id,b.city,o.fulfillment_mode_snapshot
    from public.orders o
    join public.store_branches b on b.id=o.branch_id
    where o.status='assigned'
      and o.courier_id is not null
      and o.courier_accepted_at is null
      and o.courier_acceptance_deadline_at is not null
      and o.courier_acceptance_deadline_at <= now()
    order by o.courier_acceptance_deadline_at
    for update of o skip locked
  loop
    update public.orders
    set last_unaccepted_courier_id=courier_id,
        courier_id=null,
        courier_assigned_at=null,
        courier_acceptance_deadline_at=null,
        status=case when v_expired.fulfillment_mode_snapshot='courier_purchase' then 'placed' else 'accepted' end
    where id=v_expired.id
      and courier_accepted_at is null;

    if found then
      insert into public.notifications(user_id,order_id,notification_type,title,body)
      values(v_expired.courier_id,v_expired.id,'courier_offer_expired','انتهت مهلة الطلب','تمت إعادة إسناد الطلب لعدم تأكيد الاستلام في الوقت المحدد.');
      v_count:=v_count+1;
      perform private.auto_dispatch_city(v_expired.city);
    end if;
  end loop;
  return v_count;
end;
$expire$;

revoke all on function private.reassign_expired_courier_assignments() from public,anon,authenticated;

-- Extend manager assignment for unassigned courier-purchase orders and use the configured accept deadline.
create or replace function public.admin_assign_order(p_order_id uuid,p_courier_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $admin_assign$
declare
  v_order public.orders%rowtype;
  v_deadline integer;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_order_id is null or p_courier_id is null then raise exception 'INVALID_ASSIGNMENT'; end if;

  perform pg_advisory_xact_lock(7412391,1);

  select * into v_order
  from public.orders
  where id=p_order_id
    and courier_id is null
    and (
      (status='placed' and fulfillment_mode_snapshot='courier_purchase')
      or (status='accepted' and fulfillment_mode_snapshot='merchant_accept')
    )
  for update;

  if not found then raise exception 'ORDER_NOT_WAITING_FOR_ASSIGNMENT'; end if;

  perform 1 from public.courier_profiles cp
  where cp.user_id=p_courier_id
    and cp.is_approved=true
    and cp.is_online=true
    and cp.last_seen_at > now()-interval '60 seconds'
    and cp.current_latitude is not null
    and cp.current_longitude is not null
    and not exists (
      select 1 from public.orders active
      where active.courier_id=cp.user_id
        and active.status in ('assigned','picked_up','shopping','paid_at_cashier','en_route','awaiting_customer_decision')
    )
  for update;

  if not found then raise exception 'COURIER_NOT_ONLINE_OR_HAS_ACTIVE_ORDER'; end if;

  select coalesce(courier_acceptance_deadline_seconds,60)
    into v_deadline from public.delivery_settings where singleton=true;
  v_deadline:=coalesce(v_deadline,60);

  update public.orders
  set courier_id=p_courier_id,
      status='assigned',
      courier_assigned_at=now(),
      courier_accepted_at=null,
      courier_acceptance_deadline_at=now()+make_interval(secs=>v_deadline),
      courier_dispatch_attempts=courier_dispatch_attempts+1,
      last_unaccepted_courier_id=null
  where id=p_order_id and courier_id is null;

  if not found then raise exception 'ORDER_NO_LONGER_WAITING_FOR_ASSIGNMENT'; end if;

  insert into public.notifications(user_id,order_id,notification_type,title,body)
  values(p_courier_id,p_order_id,'courier_order_assigned','طلب توصيل جديد','تم إسناد طلب إليك من إدارة JIB. أكّد الاستلام خلال المهلة.');
end;
$admin_assign$;

revoke all on function public.admin_assign_order(uuid,uuid) from public,anon;
grant execute on function public.admin_assign_order(uuid,uuid) to authenticated;

do $publication$
begin
  if not exists(
    select 1 from pg_publication_tables
    where pubname='supabase_realtime'
      and schemaname='public'
      and tablename='notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$publication$;

do $cron$
begin
  if not exists(select 1 from cron.job where jobname='jib-courier-assignment-timeout') then
    perform cron.schedule(
      'jib-courier-assignment-timeout',
      '* * * * *',
      'select private.reassign_expired_courier_assignments();'
    );
  end if;
end;
$cron$;
