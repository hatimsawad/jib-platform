drop function if exists public.get_available_courier_orders();

create function public.get_available_courier_orders()
returns table(
  order_id uuid,
  store_name text,
  branch_name text,
  branch_address text,
  distance_to_branch_km numeric,
  estimated_distance_km numeric,
  purchase_total_mad numeric,
  delivery_fee_mad numeric,
  total_mad numeric,
  courier_fee_mad numeric,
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
    o.subtotal_mad,
    o.delivery_fee_mad,
    o.total_mad,
    o.courier_fee_mad,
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
