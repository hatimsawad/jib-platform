-- Explicit courier_purchase sequence: assigned/accepted → arrived_at_store → shopping → cashier receipt → en_route → delivered.
alter table public.orders
  add column if not exists courier_arrived_at timestamptz;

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
      status='assigned'
  where id=p_order_id
    and courier_id=v_user
    and status='assigned'
    and courier_accepted_at is null;

  if not found then raise exception 'ORDER_NO_LONGER_ASSIGNED'; end if;

  insert into public.notifications(user_id,order_id,notification_type,title,body)
  select o.customer_id,o.id,'courier_accepted','تم تأكيد المندوب','أكد المندوب استلام المهمة ويتجه إلى الفرع.'
  from public.orders o where o.id=p_order_id;

  return 'assigned';
end;
$accept$;

revoke all on function public.courier_accept_assigned_order(uuid) from public,anon;
grant execute on function public.courier_accept_assigned_order(uuid) to authenticated;

create or replace function public.courier_update_order_status(p_order_id uuid,p_next_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $status$
declare
  v_order public.orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_next_status not in ('arrived_at_store','shopping','picked_up','delivered','en_route') then
    raise exception 'INVALID_COURIER_STATUS';
  end if;

  select * into v_order
  from public.orders o
  where o.id=p_order_id
    and o.courier_id=(select auth.uid())
  for update;

  if not found then raise exception 'ORDER_NOT_ASSIGNED_TO_YOU'; end if;

  if v_order.fulfillment_mode_snapshot='courier_purchase'
     and v_order.status='assigned'
     and v_order.courier_accepted_at is not null
     and p_next_status='arrived_at_store' then
    update public.orders
    set status='arrived_at_store',
        courier_arrived_at=now()
    where id=p_order_id;

  elsif v_order.fulfillment_mode_snapshot='courier_purchase'
     and v_order.status='arrived_at_store'
     and p_next_status='shopping' then
    update public.orders
    set status='shopping'
    where id=p_order_id;

  elsif v_order.fulfillment_mode_snapshot='courier_purchase'
     and v_order.status='paid_at_cashier'
     and p_next_status='en_route'
     and v_order.cashier_paid_at is not null then
    update public.orders set status='en_route' where id=p_order_id;

  elsif v_order.fulfillment_mode_snapshot='courier_purchase'
     and v_order.status='en_route'
     and p_next_status='delivered' then
    update public.orders
    set status='delivered',
        delivered_at=now(),
        payment_status='collected'
    where id=p_order_id;

    insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
    values
      ((select auth.uid()),p_order_id,'delivery_fee_earned',v_order.courier_fee_mad,'مستحق التوصيل؛ لا يخصم منه مبلغ COD'),
      ((select auth.uid()),p_order_id,'cod_collected',v_order.total_mad,'نقدية COD المحصلة بعد تسوية فروقات الكاشير');

  elsif v_order.fulfillment_mode_snapshot='merchant_accept'
     and v_order.status='assigned'
     and p_next_status='picked_up' then
    update public.orders
    set status='picked_up',picked_up_at=now()
    where id=p_order_id;

  elsif v_order.fulfillment_mode_snapshot='merchant_accept'
     and v_order.status='picked_up'
     and p_next_status='delivered' then
    update public.orders
    set status='delivered',
        delivered_at=now(),
        payment_status='collected'
    where id=p_order_id;

    insert into public.courier_wallet_ledger(courier_id,order_id,entry_type,amount_mad,note)
    values
      ((select auth.uid()),p_order_id,'delivery_fee_earned',v_order.courier_fee_mad,'مستحق التوصيل؛ لا يخصم منه مبلغ COD'),
      ((select auth.uid()),p_order_id,'cod_collected',v_order.total_mad,'نقدية COD المحصلة؛ سجل مستقل عن مستحق التوصيل');
  else
    raise exception 'INVALID_ORDER_STATE_TRANSITION';
  end if;
end;
$status$;

revoke all on function public.courier_update_order_status(uuid,text) from public,anon;
grant execute on function public.courier_update_order_status(uuid,text) to authenticated;
