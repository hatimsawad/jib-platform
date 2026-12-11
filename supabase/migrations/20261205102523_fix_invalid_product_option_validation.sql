do $$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.create_order(uuid,text,double precision,double precision,numeric,jsonb)'::regprocedure);
  -- Match the aggregation FROM clause, not the existing LEFT JOIN inside option validation.
  if position('from public.product_options o join public.product_option_groups g on g.id=o.group_id' in v_def)=0 then
    raise exception 'Expected product option aggregation join was not found';
  end if;
  v_def := replace(v_def,
    'from public.product_options o join public.product_option_groups g on g.id=o.group_id',
    'from public.product_options o left join public.product_option_groups g on g.id=o.group_id');
  execute v_def;
end $$;