-- Tighten SECURITY DEFINER public RPC role checks for JIB Preview.
-- All SECURITY DEFINER routines in public/private were verified to use SET search_path = ''.
-- The public nearby-branch lookup is intentionally callable by anon and authenticated,
-- but only through Supabase API roles and only returns explicitly published branches.
create or replace function public.get_nearby_branches(
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_limit integer default 100
)
returns table(
  store_id uuid, store_name text, store_category text, store_description text,
  store_city text, store_logo_url text, branch_id uuid, branch_name text,
  branch_city text, branch_address text, distance_km numeric, is_open_now boolean,
  verified_product_count integer, has_verified_products boolean,
  opening_hours jsonb, hours_mode text, timezone text,
  availability_override text, maps_url text
)
language plpgsql
security definer
set search_path = ''
as $nearby$
begin
  if coalesce((select auth.role()),'') not in ('anon','authenticated') then
    raise exception 'ROLE_NOT_ALLOWED';
  end if;
  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_CUSTOMER_LOCATION_REQUIRED';
  end if;

  return query
  select
    s.id,s.name,s.category,s.description,s.city,s.logo_url,
    b.id,b.name,b.city,b.address,
    round((
      6371*2*asin(least(1,sqrt(
        power(sin(radians((p_customer_latitude-b.latitude)/2)),2)+
        cos(radians(b.latitude))*cos(radians(p_customer_latitude))*
        power(sin(radians((p_customer_longitude-b.longitude)/2)),2)
      )))
    )::numeric,2),
    public.is_branch_open_now(b.id),
    (select count(distinct p.id)::integer
       from public.products p
       join public.price_snapshots ps
         on ps.product_id=p.id and ps.branch_id=b.id
        and ps.verification_status='verified' and ps.price_kind='exact'
       where p.store_id=s.id and p.status='approved' and p.is_available=true),
    exists(
      select 1 from public.products p
      join public.price_snapshots ps
        on ps.product_id=p.id and ps.branch_id=b.id
       and ps.verification_status='verified' and ps.price_kind='exact'
      where p.store_id=s.id and p.status='approved' and p.is_available=true
    ),
    b.opening_hours,b.hours_mode,b.timezone,b.availability_override,b.maps_url
  from public.stores s
  join public.store_branches b on b.store_id=s.id
  where s.status='approved'
    and b.status='approved'
    and b.customer_visible is true
    and b.latitude is not null
    and b.longitude is not null
  order by case when public.is_branch_open_now(b.id) then 0 else 1 end, 11 asc
  limit greatest(1,least(coalesce(p_limit,100),300));
end;
$nearby$;

create or replace function public.get_delivery_quote(
  p_branch_id uuid,
  p_customer_latitude double precision,
  p_customer_longitude double precision
)
returns table(
  branch_id uuid,
  estimated_distance_km numeric,
  customer_delivery_fee_mad numeric,
  courier_fee_mad numeric
)
language plpgsql
security definer
set search_path = ''
as $quote$
declare
  v_branch public.store_branches%rowtype;
  v_distance numeric(8,2);
begin
  if (select auth.uid()) is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_DELIVERY_LOCATION_REQUIRED';
  end if;

  select b.* into v_branch
  from public.store_branches b
  join public.stores s on s.id = b.store_id
  where b.id = p_branch_id
    and b.status = 'approved'
    and b.customer_visible is true
    and b.is_open = true
    and b.latitude is not null
    and b.longitude is not null
    and public.is_branch_open_now(b.id)
    and s.status = 'approved';

  if not found then raise exception 'BRANCH_NOT_AVAILABLE'; end if;

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);

  return query
  select p_branch_id,v_distance,
         private.customer_delivery_fee_for_distance(v_distance),
         null::numeric;
end;
$quote$;

revoke all on function public.get_delivery_quote(uuid,double precision,double precision) from public, anon;
grant execute on function public.get_delivery_quote(uuid,double precision,double precision) to authenticated;
revoke all on function public.get_nearby_branches(double precision,double precision,integer) from public;
grant execute on function public.get_nearby_branches(double precision,double precision,integer) to anon,authenticated;
