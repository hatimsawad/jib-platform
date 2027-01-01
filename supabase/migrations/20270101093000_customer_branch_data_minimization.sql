-- Do not send branch names, branch addresses or map links to customer clients.
-- Customer clients receive only the internal branch id, city, distance and eligibility metadata.

create or replace function public.get_customer_catalog_customer()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_catalog jsonb;
  v_branches jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  v_catalog := public.get_customer_catalog();

  select coalesce(jsonb_agg(value - 'name' - 'address'), '[]'::jsonb)
    into v_branches
  from jsonb_array_elements(coalesce(v_catalog->'branches', '[]'::jsonb)) as branch(value);

  return jsonb_set(
    coalesce(v_catalog, '{}'::jsonb),
    '{branches}',
    coalesce(v_branches, '[]'::jsonb),
    true
  );
end;
$function$;

create or replace function public.get_nearby_branch_candidates(
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_limit integer default 100
)
returns table(
  store_id uuid,
  store_city text,
  branch_id uuid,
  branch_city text,
  distance_km numeric,
  is_open_now boolean,
  verified_product_count integer,
  has_verified_products boolean,
  opening_hours jsonb,
  hours_mode text,
  timezone text,
  availability_override text
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if (select auth.uid()) is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_CUSTOMER_LOCATION_REQUIRED';
  end if;

  return query
  select
    s.id,
    s.city,
    b.id,
    coalesce(nullif(b.city, ''), s.city),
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
    b.opening_hours,b.hours_mode,b.timezone,b.availability_override
  from public.stores s
  join public.store_branches b on b.store_id=s.id
  where s.status='approved'
    and b.status='approved'
    and b.customer_visible is true
    and b.latitude is not null
    and b.longitude is not null
    and lower(trim(coalesce(nullif(b.city,''),s.city,'')))='rabat'
  order by case when public.is_branch_open_now(b.id) then 0 else 1 end, 5 asc
  limit greatest(1,least(coalesce(p_limit,100),300));
end;
$function$;

revoke all on function public.get_customer_catalog_customer() from public, anon, authenticated;
grant execute on function public.get_customer_catalog_customer() to authenticated;

revoke all on function public.get_nearby_branch_candidates(double precision,double precision,integer) from public, anon, authenticated;
grant execute on function public.get_nearby_branch_candidates(double precision,double precision,integer) to authenticated;

revoke all on function public.get_customer_catalog() from public, anon, authenticated;
revoke all on function public.get_nearby_branches(double precision,double precision,integer) from public, anon, authenticated;
