-- Customer-scoped live courier location while an assigned order is active.
create table if not exists public.order_live_locations (
 order_id uuid primary key references public.orders(id) on delete cascade,
 courier_id uuid not null references public.courier_profiles(user_id) on delete cascade,
 latitude double precision not null check(latitude between -90 and 90),
 longitude double precision not null check(longitude between -180 and 180),
 accuracy_m double precision,
 updated_at timestamptz not null default now()
);
alter table public.order_live_locations enable row level security;
revoke all on public.order_live_locations from anon,authenticated;
grant all on public.order_live_locations to service_role;
create or replace function public.get_customer_order_live_locations()
returns table(order_id uuid,latitude double precision,longitude double precision,updated_at timestamptz)
language plpgsql stable security definer set search_path=''
as $function$
declare v_user uuid := (select auth.uid());
begin
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 return query select l.order_id,l.latitude,l.longitude,l.updated_at from public.order_live_locations l
 join public.orders o on o.id=l.order_id where o.customer_id=v_user and o.status in ('assigned','picked_up')
 and l.updated_at>now()-interval '2 minutes';
end;
$function$;
revoke all on function public.get_customer_order_live_locations() from public,anon;
grant execute on function public.get_customer_order_live_locations() to authenticated;
create or replace function public.courier_heartbeat(p_latitude double precision,p_longitude double precision,p_accuracy_m double precision default null)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_last_seen timestamptz; v_user uuid := (select auth.uid());
begin
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then raise exception 'VALID_LOCATION_REQUIRED'; end if;
 if p_accuracy_m is not null and (p_accuracy_m<0 or p_accuracy_m>100000) then raise exception 'INVALID_LOCATION_ACCURACY'; end if;
 select cp.last_seen_at into v_last_seen from public.courier_profiles cp where cp.user_id=v_user and cp.is_approved=true and cp.is_online=true for update;
 if not found then raise exception 'COURIER_NOT_ONLINE'; end if;
 update public.courier_profiles set current_latitude=p_latitude,current_longitude=p_longitude,last_seen_at=now() where user_id=v_user;
 insert into public.order_live_locations(order_id,courier_id,latitude,longitude,accuracy_m,updated_at)
 select o.id,v_user,p_latitude,p_longitude,p_accuracy_m,now() from public.orders o where o.courier_id=v_user and o.status in ('assigned','picked_up')
 on conflict(order_id) do update set courier_id=excluded.courier_id,latitude=excluded.latitude,longitude=excluded.longitude,accuracy_m=excluded.accuracy_m,updated_at=now();
 if v_last_seen is null or v_last_seen<now()-interval '15 seconds' then
  insert into public.courier_location_events(courier_id,latitude,longitude,accuracy_m) values(v_user,p_latitude,p_longitude,p_accuracy_m);
 end if;
end;
$function$;
revoke all on function public.courier_heartbeat(double precision,double precision,double precision) from public,anon;
grant execute on function public.courier_heartbeat(double precision,double precision,double precision) to authenticated;
create or replace function public.cleanup_order_live_location() returns trigger language plpgsql set search_path=''
as $function$ begin if new.status in ('delivered','cancelled') then delete from public.order_live_locations where order_id=new.id; end if; return new; end; $function$;
drop trigger if exists cleanup_order_live_location on public.orders;
create trigger cleanup_order_live_location after update of status on public.orders for each row execute function public.cleanup_order_live_location();
do $$ begin if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='orders') then alter publication supabase_realtime add table public.orders; end if; end $$;
