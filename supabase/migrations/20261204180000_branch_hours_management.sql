-- Independent opening hours and availability controls for every JIB branch.
alter table public.store_branches
  add column if not exists hours_mode text not null default 'automatic'
    check (hours_mode in ('automatic','always_open')),
  add column if not exists timezone text not null default 'Africa/Casablanca',
  add column if not exists opening_hours jsonb not null default
    '{"mon":{"open":"08:00","close":"01:00","closed":false},"tue":{"open":"08:00","close":"01:00","closed":false},"wed":{"open":"08:00","close":"01:00","closed":false},"thu":{"open":"08:00","close":"01:00","closed":false},"fri":{"open":"08:00","close":"01:00","closed":false},"sat":{"open":"08:00","close":"01:00","closed":false},"sun":{"open":"08:00","close":"01:00","closed":false}}'::jsonb,
  add column if not exists availability_override text not null default 'schedule'
    check (availability_override in ('schedule','open','closed'));

create or replace function public.is_branch_open_now(p_branch_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_branch public.store_branches%rowtype;
  v_now timestamp;
  v_day text;
  v_prev_day text;
  v_today jsonb;
  v_yesterday jsonb;
  v_open time;
  v_close time;
  v_prev_open time;
  v_prev_close time;
begin
  select * into v_branch from public.store_branches where id=p_branch_id;
  if not found or v_branch.status <> 'approved' or not v_branch.is_open then return false; end if;
  if v_branch.availability_override='open' then return true; end if;
  if v_branch.availability_override='closed' then return false; end if;
  if v_branch.hours_mode='always_open' then return true; end if;
  v_now := now() at time zone coalesce(nullif(v_branch.timezone,''),'Africa/Casablanca');
  v_day := lower(to_char(v_now,'Dy'));
  v_prev_day := lower(to_char(v_now - interval '1 day','Dy'));
  v_day := case v_day when 'mon' then 'mon' when 'tue' then 'tue' when 'wed' then 'wed' when 'thu' then 'thu' when 'fri' then 'fri' when 'sat' then 'sat' else 'sun' end;
  v_prev_day := case v_prev_day when 'mon' then 'mon' when 'tue' then 'tue' when 'wed' then 'wed' when 'thu' then 'thu' when 'fri' then 'fri' when 'sat' then 'sat' else 'sun' end;
  v_today := v_branch.opening_hours -> v_day;
  v_yesterday := v_branch.opening_hours -> v_prev_day;
  if coalesce((v_today->>'closed')::boolean,false)=false then
    v_open := nullif(v_today->>'open','')::time;
    v_close := nullif(v_today->>'close','')::time;
    if v_open is not null and v_close is not null then
      if v_open < v_close and v_now::time >= v_open and v_now::time < v_close then return true; end if;
      if v_open > v_close and v_now::time >= v_open then return true; end if;
    end if;
  end if;
  if coalesce((v_yesterday->>'closed')::boolean,false)=false then
    v_prev_open := nullif(v_yesterday->>'open','')::time;
    v_prev_close := nullif(v_yesterday->>'close','')::time;
    if v_prev_open is not null and v_prev_close is not null
       and v_prev_open > v_prev_close and v_now::time < v_prev_close then return true; end if;
  end if;
  return false;
end;
$function$;

revoke all on function public.is_branch_open_now(uuid) from public, anon, authenticated;

-- Keep the order RPC as the final authority; never trust only browser-side opening status.
do $$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.create_order(uuid,text,double precision,double precision,numeric,jsonb)'::regprocedure);
  if position('and b.is_open = true' in v_def)=0 then
    raise exception 'Expected create_order availability guard was not found';
  end if;
  v_def := replace(v_def, 'and b.is_open = true', 'and public.is_branch_open_now(b.id)');
  execute v_def;
end $$;
