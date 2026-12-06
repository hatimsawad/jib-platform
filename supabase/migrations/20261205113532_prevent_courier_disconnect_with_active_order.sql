do $migration$
declare
  v_definition text;
  v_old text := $old$
  else
    update public.courier_profiles
    set is_online=false,current_latitude=null,current_longitude=null,last_seen_at=null
    where user_id=v_user;
  end if;
$old$;
  v_new text := $new$
  else
    if exists (
      select 1 from public.orders o
      where o.courier_id=v_user and o.status in ('assigned','picked_up')
    ) then
      raise exception 'COURIER_HAS_ACTIVE_ORDERS';
    end if;
    update public.courier_profiles
    set is_online=false,current_latitude=null,current_longitude=null,last_seen_at=null
    where user_id=v_user;
  end if;
$new$;
begin
  v_definition := pg_get_functiondef('public.courier_set_online(boolean,double precision,double precision)'::regprocedure);
  if position(v_old in v_definition) = 0 then
    raise exception 'EXPECTED_COURIER_SET_ONLINE_OFFLINE_BLOCK_NOT_FOUND';
  end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;
