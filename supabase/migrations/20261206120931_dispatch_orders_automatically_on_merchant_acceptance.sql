
create or replace function private.auto_dispatch_accepted_orders()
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

create or replace function public.admin_auto_assign_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  return private.auto_dispatch_accepted_orders();
end;
$function$;

create or replace function private.dispatch_after_order_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform private.auto_dispatch_accepted_orders();
  return new;
end;
$function$;

drop trigger if exists orders_auto_dispatch_after_accept on public.orders;
create trigger orders_auto_dispatch_after_accept
after update of status on public.orders
for each row
when (new.status='accepted' and old.status is distinct from new.status)
execute function private.dispatch_after_order_accepted();

revoke all on function private.auto_dispatch_accepted_orders() from public, anon, authenticated;
revoke all on function private.dispatch_after_order_accepted() from public, anon, authenticated;
revoke all on function public.admin_auto_assign_orders() from public, anon;
grant execute on function public.admin_auto_assign_orders() to authenticated;
