-- Expose only customer-safe delivery settings to public sessions.
-- Compensation bands remain available to authenticated JIB administrators only.
create or replace function public.get_delivery_settings()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare
  v_row public.delivery_settings%rowtype;
  v_result jsonb;
begin
  select * into v_row from public.delivery_settings where singleton=true limit 1;
  if not found then return null; end if;
  v_result:=to_jsonb(v_row);
  if not coalesce((select private.is_admin()),false) then
    v_result:=v_result-array['courier_compensation_model','courier_compensation_bands','courier_acceptance_deadline_seconds'];
  end if;
  return v_result;
end;
$function$;
revoke all on function public.get_delivery_settings() from public;
grant execute on function public.get_delivery_settings() to anon,authenticated;