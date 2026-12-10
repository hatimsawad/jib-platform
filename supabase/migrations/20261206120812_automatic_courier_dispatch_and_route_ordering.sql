
alter table public.orders
  add column if not exists courier_route_sequence integer not null default 0;
alter table public.orders
  drop constraint if exists orders_courier_route_sequence_check;
alter table public.orders
  add constraint orders_courier_route_sequence_check check (courier_route_sequence >= 0);
create index if not exists orders_courier_route_active_idx
  on public.orders(courier_id, courier_route_sequence, created_at)
  where status in ('assigned','picked_up');

create or replace function public.admin_auto_assign_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order record;
  v_courier_id uuid;
  v_active_count integer;
  v_next_sequence integer;
  v_assigned integer := 0;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  perform pg_advisory_xact_lock(7412391, 1);

  for v_order in
    select o.id, o.customer_latitude, o.customer_longitude,
           b.latitude as pickup_latitude, b.longitude as pickup_longitude, b.city
    from public.orders o
    join public.store_branches b on b.id=o.branch_id
    where o.status='accepted' and o.courier_id is null
      and o.customer_latitude is not null and o.customer_longitude is not null
      and b.latitude is not null and b.longitude is not null
      and b.status='approved'
    order by o.created_at, o.id
    for update of o skip locked
  loop
    select cp.user_id, active.active_count
      into v_courier_id, v_active_count
    from public.courier_profiles cp
    cross join lateral (
      select count(*)::integer as active_count
      from public.orders ao
      where ao.courier_id=cp.user_id and ao.status in ('assigned','picked_up')
    ) active
    where cp.is_approved=true and cp.is_online=true
      and cp.last_seen_at > now()-interval '60 seconds'
      and cp.current_latitude is not null and cp.current_longitude is not null
      and active.active_count < 3
      and (
        active.active_count=0
        or exists (
          select 1
          from public.orders route_order
          join public.store_branches route_branch on route_branch.id=route_order.branch_id
          where route_order.courier_id=cp.user_id
            and route_order.status in ('assigned','picked_up')
            and lower(trim(coalesce(route_branch.city,'')))=lower(trim(coalesce(v_order.city,'')))
            and route_order.customer_latitude is not null
            and route_order.customer_longitude is not null
            and 6371 * acos(least(1.0,greatest(-1.0,
              sin(radians(route_order.customer_latitude))*sin(radians(v_order.customer_latitude)) +
              cos(radians(route_order.customer_latitude))*cos(radians(v_order.customer_latitude))*
              cos(radians(route_order.customer_longitude-v_order.customer_longitude))
            ))) <= 4.0
        )
      )
    order by
      6371 * acos(least(1.0,greatest(-1.0,
        sin(radians(cp.current_latitude))*sin(radians(v_order.pickup_latitude)) +
        cos(radians(cp.current_latitude))*cos(radians(v_order.pickup_latitude))*
        cos(radians(cp.current_longitude-v_order.pickup_longitude))
      ))) + active.active_count * 2.0,
      cp.last_seen_at desc
    limit 1;

    if v_courier_id is not null then
      select coalesce(max(o.courier_route_sequence),0)+1
        into v_next_sequence
      from public.orders o
      where o.courier_id=v_courier_id and o.status in ('assigned','picked_up');

      update public.orders
      set courier_id=v_courier_id,
          status='assigned',
          courier_assigned_at=now(),
          courier_route_sequence=v_next_sequence
      where id=v_order.id and courier_id is null and status='accepted';

      if found then v_assigned := v_assigned + 1; end if;
    end if;
    v_courier_id := null;
  end loop;
  return v_assigned;
end;
$function$;

create or replace function public.admin_assign_order(p_order_id uuid, p_courier_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_active_count integer;
  v_next_sequence integer;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_order_id is null or p_courier_id is null then raise exception 'INVALID_ASSIGNMENT'; end if;
  perform pg_advisory_xact_lock(7412391, 1);

  select * into v_order from public.orders
  where id=p_order_id and courier_id is null and status='accepted'
  for update;
  if not found then raise exception 'ORDER_NOT_WAITING_FOR_MANUAL_ASSIGNMENT'; end if;

  perform 1 from public.courier_profiles cp
  where cp.user_id=p_courier_id and cp.is_approved=true and cp.is_online=true
    and cp.last_seen_at > now()-interval '60 seconds'
    and cp.current_latitude is not null and cp.current_longitude is not null
  for update;
  if not found then raise exception 'COURIER_NOT_ONLINE_OR_LOCATION_STALE'; end if;

  select count(*)::integer into v_active_count
  from public.orders o
  where o.courier_id=p_courier_id and o.status in ('assigned','picked_up');
  if v_active_count >= 3 then raise exception 'COURIER_ACTIVE_ORDER_LIMIT'; end if;

  if v_active_count > 0 and not exists (
    select 1
    from public.orders route_order
    join public.store_branches route_branch on route_branch.id=route_order.branch_id
    join public.store_branches new_branch on new_branch.id=v_order.branch_id
    where route_order.courier_id=p_courier_id
      and route_order.status in ('assigned','picked_up')
      and lower(trim(coalesce(route_branch.city,'')))=lower(trim(coalesce(new_branch.city,'')))
      and route_order.customer_latitude is not null and route_order.customer_longitude is not null
      and v_order.customer_latitude is not null and v_order.customer_longitude is not null
      and 6371 * acos(least(1.0,greatest(-1.0,
        sin(radians(route_order.customer_latitude))*sin(radians(v_order.customer_latitude)) +
        cos(radians(route_order.customer_latitude))*cos(radians(v_order.customer_latitude))*
        cos(radians(route_order.customer_longitude-v_order.customer_longitude))
      ))) <= 4.0
  ) then raise exception 'COURIER_ROUTE_NOT_COMPATIBLE'; end if;

  select coalesce(max(o.courier_route_sequence),0)+1 into v_next_sequence
  from public.orders o
  where o.courier_id=p_courier_id and o.status in ('assigned','picked_up');

  update public.orders
  set courier_id=p_courier_id,status='assigned',courier_assigned_at=now(),
      courier_route_sequence=v_next_sequence
  where id=p_order_id and courier_id is null and status='accepted';
  if not found then raise exception 'ORDER_NOT_WAITING_FOR_MANUAL_ASSIGNMENT'; end if;
end;
$function$;

create or replace function public.admin_reorder_courier_order(p_order_id uuid, p_new_sequence integer)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_courier_id uuid;
  v_status text;
  v_offset integer;
  v_assigned_count integer;
  v_remaining uuid[];
  v_order_ids uuid[];
  v_target_position integer;
  v_row record;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_order_id is null or p_new_sequence is null then raise exception 'INVALID_ROUTE_POSITION'; end if;
  perform pg_advisory_xact_lock(7412391, 1);

  select courier_id,status into v_courier_id,v_status
  from public.orders where id=p_order_id for update;
  if not found or v_courier_id is null or v_status <> 'assigned' then
    raise exception 'ORDER_NOT_REORDERABLE';
  end if;

  select count(*)::integer into v_offset
  from public.orders where courier_id=v_courier_id and status='picked_up';
  select count(*)::integer into v_assigned_count
  from public.orders where courier_id=v_courier_id and status='assigned';
  if p_new_sequence < v_offset+1 or p_new_sequence > v_offset+v_assigned_count then
    raise exception 'INVALID_ROUTE_POSITION';
  end if;

  select array_agg(id order by courier_route_sequence,created_at)
    into v_remaining
  from public.orders
  where courier_id=v_courier_id and status='assigned' and id<>p_order_id;

  v_target_position := p_new_sequence-v_offset;
  v_order_ids :=
    coalesce(v_remaining[1:v_target_position-1],array[]::uuid[])
    || array[p_order_id]
    || coalesce(v_remaining[v_target_position:cardinality(v_remaining)],array[]::uuid[]);

  for v_row in
    select item.id,item.position
    from unnest(v_order_ids) with ordinality as item(id,position)
  loop
    update public.orders
    set courier_route_sequence=v_offset+v_row.position::integer
    where id=v_row.id;
  end loop;
end;
$function$;

revoke all on function public.admin_auto_assign_orders() from public, anon;
revoke all on function public.admin_assign_order(uuid,uuid) from public, anon;
revoke all on function public.admin_reorder_courier_order(uuid,integer) from public, anon;
grant execute on function public.admin_auto_assign_orders() to authenticated;
grant execute on function public.admin_assign_order(uuid,uuid) to authenticated;
grant execute on function public.admin_reorder_courier_order(uuid,integer) to authenticated;
