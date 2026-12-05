-- Server-side idempotency for customer order creation.
-- A request key is scoped to the authenticated customer and is never exposed through the Data API.
create table if not exists private.order_request_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  order_id uuid references public.orders(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, request_id),
  unique (order_id)
);

revoke all on table private.order_request_keys from public, anon, authenticated, service_role;

create or replace function public.create_order_idempotent(
  p_request_id uuid,
  p_branch_id uuid,
  p_delivery_address text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_expected_delivery_fee numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_order_id uuid;
  v_reserved_request_id uuid;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_request_id is null then
    raise exception 'ORDER_REQUEST_KEY_REQUIRED';
  end if;

  insert into private.order_request_keys(user_id, request_id)
  values (v_user, p_request_id)
  on conflict (user_id, request_id) do nothing
  returning request_id into v_reserved_request_id;

  if v_reserved_request_id is null then
    select order_id into v_order_id
    from private.order_request_keys
    where user_id = v_user and request_id = p_request_id;

    if v_order_id is null then
      raise exception 'ORDER_REQUEST_IN_PROGRESS';
    end if;
    return v_order_id;
  end if;

  v_order_id := public.create_order(
    p_branch_id,
    p_delivery_address,
    p_customer_latitude,
    p_customer_longitude,
    p_expected_delivery_fee,
    p_items
  );

  update private.order_request_keys
  set order_id = v_order_id
  where user_id = v_user and request_id = p_request_id;

  return v_order_id;
end;
$function$;

revoke all on function public.create_order(uuid,text,double precision,double precision,numeric,jsonb)
  from public, anon, authenticated;
grant execute on function public.create_order_idempotent(uuid,uuid,text,double precision,double precision,numeric,jsonb)
  to authenticated;
