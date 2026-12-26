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
$claim$;

revoke all on function public.claim_available_courier_order(uuid) from public,anon;
grant execute on function public.claim_available_courier_order(uuid) to authenticated;
