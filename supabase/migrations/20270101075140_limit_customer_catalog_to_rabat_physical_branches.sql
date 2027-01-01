-- Customer catalog endpoint returns physical Rabat branches only.
-- Other cities (including temporarily excluded Sale) are never sent to customer clients.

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
  from jsonb_array_elements(coalesce(v_catalog->'branches', '[]'::jsonb)) as branch(value)
  where value->>'branch_type' = 'physical'
    and lower(trim(coalesce(value->>'city',''))) in ('rabat','الرباط');

  return jsonb_set(
    coalesce(v_catalog, '{}'::jsonb),
    '{branches}',
    coalesce(v_branches, '[]'::jsonb),
    true
  );
end;
$function$;
