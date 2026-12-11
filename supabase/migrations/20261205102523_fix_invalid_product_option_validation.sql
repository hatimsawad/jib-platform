do $$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.create_order(uuid,text,double precision,double precision,numeric,jsonb)'::regprocedure);
  if position('join public.product_option_groups g on g.id=o.group_id' in v_def)=0 then
    raise exception 'Expected option validation join was not found';
  end if;
  v_def := replace(v_def,
    'join public.product_option_groups g on g.id=o.group_id',
    'left join public.product_option_groups g on g.id=o.group_id');
  execute v_def;
end $$;