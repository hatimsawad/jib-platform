create or replace function public.admin_list_customers(
  p_limit integer default 100,p_offset integer default 0,p_search text default null
)
returns table(
  customer_id uuid,full_name text,phone text,created_at timestamptz,
  orders_count integer,delivered_orders integer,total_spent_mad numeric,last_order_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $customers$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  return query
  select p.id,p.full_name,p.phone,p.created_at,
         count(o.id)::integer,
         count(o.id) filter(where o.status='delivered')::integer,
         coalesce(sum(o.total_mad) filter(where o.status='delivered'),0)::numeric,
         max(o.created_at)
  from public.profiles p
  left join public.orders o on o.customer_id=p.id
  where not exists(select 1 from public.admin_users a where a.user_id=p.id)
    and (p_search is null or p_search='' or
      (coalesce(p.full_name,'')||' '||coalesce(p.phone,'')) ilike '%'||p_search||'%')
  group by p.id,p.full_name,p.phone,p.created_at
  order by max(o.created_at) desc nulls last,p.created_at desc
  limit greatest(1,least(coalesce(p_limit,100),500))
  offset greatest(0,coalesce(p_offset,0));
end;
$customers$;

revoke all on function public.admin_list_customers(integer,integer,text) from public,anon;
grant execute on function public.admin_list_customers(integer,integer,text) to authenticated;
