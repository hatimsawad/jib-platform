-- Manager order status changes and manual courier reassignment with durable history.
alter table public.orders
  add column if not exists cancellation_reason text,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null;

create table if not exists public.order_admin_status_history(
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  old_status text not null,
  new_status text not null,
  old_courier_id uuid,
  new_courier_id uuid,
  reason text not null,
  created_at timestamptz not null default now()
);
alter table public.order_admin_status_history enable row level security;
drop policy if exists order_admin_status_history_admin_read on public.order_admin_status_history;
create policy order_admin_status_history_admin_read
on public.order_admin_status_history for select to authenticated
using((select private.is_admin()));
revoke all on public.order_admin_status_history from public,anon,authenticated;
grant select on public.order_admin_status_history to authenticated;

drop trigger if exists audit_order_admin_status_history on public.order_admin_status_history;
create trigger audit_order_admin_status_history
after insert or update or delete on public.order_admin_status_history
for each row execute function private.audit_jib_price_change();

create or replace function public.admin_update_order_status(
  p_order_id uuid,p_status text,p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $status$
declare
  v_order public.orders%rowtype;
  v_new_courier uuid;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_order_id is null or p_status not in (
    'placed','accepted','assigned','arrived_at_store','shopping','paid_at_cashier',
    'picked_up','en_route','awaiting_customer_decision','delivered','cancelled'
  ) then raise exception 'INVALID_ORDER_STATUS'; end if;
  if length(trim(coalesce(p_reason,'')))<5 then raise exception 'STATUS_CHANGE_REASON_REQUIRED'; end if;

  select * into v_order from public.orders where id=p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status in ('delivered','cancelled') and p_status<>v_order.status then
    raise exception 'TERMINAL_ORDER_STATUS';
  end if;
  if p_status='assigned' and v_order.courier_id is null then
    raise exception 'COURIER_REQUIRED_FOR_ASSIGNED_STATUS';
  end if;
  if p_status='delivered' and v_order.payment_status not in ('collected','reconciled') then
    raise exception 'COD_NOT_COLLECTED';
  end if;
  if p_status='cancelled' and (v_order.cashier_paid_at is not null or v_order.status in ('shopping','paid_at_cashier','picked_up','en_route','awaiting_customer_decision')) then
    raise exception 'CANNOT_CANCEL_AFTER_PURCHASE';
  end if;

  v_new_courier:=case when p_status='cancelled' then null else v_order.courier_id end;
  update public.orders
  set status=p_status,
      courier_id=v_new_courier,
      cancellation_reason=case when p_status='cancelled' then trim(p_reason) else cancellation_reason end,
      cancelled_by=case when p_status='cancelled' then (select auth.uid()) else cancelled_by end,
      cancelled_at=case when p_status='cancelled' then now() else cancelled_at end,
      delivered_at=case when p_status='delivered' then coalesce(delivered_at,now()) else delivered_at end,
      updated_at=now()
  where id=p_order_id;

  insert into public.order_admin_status_history(order_id,actor_id,old_status,new_status,old_courier_id,new_courier_id,reason)
  values(p_order_id,(select auth.uid()),v_order.status,p_status,v_order.courier_id,v_new_courier,trim(p_reason));
end;
$status$;

create or replace function public.admin_reassign_order(
  p_order_id uuid,p_courier_id uuid,p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $reassign$
declare
  v_order public.orders%rowtype;
  v_deadline integer;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_order_id is null or p_courier_id is null or length(trim(coalesce(p_reason,'')))<5 then
    raise exception 'ORDER_COURIER_AND_REASON_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(7412391,1);
  select * into v_order from public.orders where id=p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status not in ('placed','accepted','assigned','arrived_at_store') or v_order.cashier_paid_at is not null then
    raise exception 'ORDER_NOT_REASSIGNABLE_AFTER_PURCHASE';
  end if;
  if v_order.courier_id=p_courier_id then raise exception 'COURIER_ALREADY_ASSIGNED'; end if;

  perform 1
  from public.courier_profiles cp
  where cp.user_id=p_courier_id
    and cp.is_approved=true
    and cp.is_online=true
    and cp.last_seen_at>now()-interval '60 seconds'
    and cp.current_latitude is not null
    and cp.current_longitude is not null
    and not exists(
      select 1 from public.orders active
      where active.courier_id=cp.user_id
        and active.id<>p_order_id
        and active.status in ('assigned','arrived_at_store','picked_up','shopping','paid_at_cashier','en_route','awaiting_customer_decision')
    )
  for update;
  if not found then raise exception 'COURIER_NOT_ONLINE_OR_HAS_ACTIVE_ORDER'; end if;

  select coalesce(courier_acceptance_deadline_seconds,60)
    into v_deadline from public.delivery_settings where singleton=true;
  v_deadline:=coalesce(v_deadline,60);

  update public.orders
  set courier_id=p_courier_id,
      status='assigned',
      courier_assigned_at=now(),
      courier_accepted_at=null,
      courier_acceptance_deadline_at=now()+make_interval(secs=>v_deadline),
      courier_dispatch_attempts=courier_dispatch_attempts+1,
      last_unaccepted_courier_id=v_order.courier_id,
      updated_at=now()
  where id=p_order_id;

  insert into public.notifications(user_id,order_id,notification_type,title,body)
  values(p_courier_id,p_order_id,'courier_order_assigned','طلب توصيل جديد','تم إسناد طلب إليك من إدارة JIB. أكّد الاستلام خلال المهلة.');

  insert into public.order_admin_status_history(order_id,actor_id,old_status,new_status,old_courier_id,new_courier_id,reason)
  values(p_order_id,(select auth.uid()),v_order.status,'assigned',v_order.courier_id,p_courier_id,trim(p_reason));
end;
$reassign$;

revoke all on function public.admin_update_order_status(uuid,text,text) from public,anon;
revoke all on function public.admin_reassign_order(uuid,uuid,text) from public,anon;
grant execute on function public.admin_update_order_status(uuid,text,text) to authenticated;
grant execute on function public.admin_reassign_order(uuid,uuid,text) to authenticated;
