-- Public nearby-branch discovery without exposing precise branch coordinates.
create or replace function public.get_nearby_branches(
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_limit integer default 100
)
returns table(
  store_id uuid,
  store_name text,
  store_category text,
  store_description text,
  store_city text,
  store_logo_url text,
  branch_id uuid,
  branch_name text,
  branch_city text,
  branch_address text,
  distance_km numeric,
  is_open_now boolean,
  verified_product_count integer,
  has_verified_products boolean
)
language plpgsql
security definer
set search_path = ''
as $nearby$
begin
  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_CUSTOMER_LOCATION_REQUIRED';
  end if;

  return query
  select
    s.id,
    s.name,
    s.category,
    s.description,
    s.city,
    s.logo_url,
    b.id,
    b.name,
    b.city,
    b.address,
    round((
      6371 * 2 * asin(least(1, sqrt(
        power(sin(radians((p_customer_latitude - b.latitude) / 2)),2) +
        cos(radians(b.latitude)) * cos(radians(p_customer_latitude)) *
        power(sin(radians((p_customer_longitude - b.longitude) / 2)),2)
      )))
    )::numeric,2),
    public.is_branch_open_now(b.id),
    (
      select count(distinct p.id)::integer
      from public.products p
      join public.price_snapshots ps
        on ps.product_id = p.id
       and ps.branch_id = b.id
       and ps.verification_status = 'verified'
       and ps.price_kind = 'exact'
      where p.store_id = s.id
        and p.status = 'approved'
        and p.is_available = true
    ),
    exists(
      select 1
      from public.products p
      join public.price_snapshots ps
        on ps.product_id = p.id
       and ps.branch_id = b.id
       and ps.verification_status = 'verified'
       and ps.price_kind = 'exact'
      where p.store_id = s.id
        and p.status = 'approved'
        and p.is_available = true
    )
  from public.stores s
  join public.store_branches b on b.store_id = s.id
  where s.status = 'approved'
    and b.status = 'approved'
    and b.is_open = true
    and b.latitude is not null
    and b.longitude is not null
    and public.is_branch_open_now(b.id)
  order by 11 asc
  limit greatest(1,least(coalesce(p_limit,100),300));
end;
$nearby$;

revoke all on function public.get_nearby_branches(double precision,double precision,integer)
  from public;
grant execute on function public.get_nearby_branches(double precision,double precision,integer)
  to anon, authenticated;
