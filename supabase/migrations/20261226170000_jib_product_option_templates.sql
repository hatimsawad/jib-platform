-- Reusable one-group option templates that can be applied to multiple products.
create table if not exists public.product_option_templates(
  id uuid primary key default gen_random_uuid(),
  name text not null unique check(length(trim(name)) between 2 and 100),
  description text,
  group_definition jsonb not null check(jsonb_typeof(group_definition)='object'),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_option_template_applications(
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.product_option_templates(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete cascade,
  applied_by uuid references auth.users(id) on delete set null,
  applied_at timestamptz not null default now(),
  unique(template_id,product_id)
);

alter table public.product_option_templates enable row level security;
alter table public.product_option_template_applications enable row level security;

drop policy if exists product_option_templates_admin_manage on public.product_option_templates;
create policy product_option_templates_admin_manage
on public.product_option_templates for all to authenticated
using((select private.is_admin()))
with check((select private.is_admin()));

drop policy if exists product_option_template_applications_admin_read on public.product_option_template_applications;
create policy product_option_template_applications_admin_read
on public.product_option_template_applications for select to authenticated
using((select private.is_admin()));

revoke all on public.product_option_templates,public.product_option_template_applications from public,anon,authenticated;
grant select,insert,update,delete on public.product_option_templates to authenticated;
grant select on public.product_option_template_applications to authenticated;

create or replace function public.admin_create_product_option_template(
  p_name text,p_description text,p_group_definition jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $create$
declare
  v_group_title text;
  v_selection text;
  v_required boolean;
  v_min integer;
  v_max integer;
  v_option jsonb;
  v_count integer:=0;
  v_id uuid;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if length(trim(coalesce(p_name,'')))<2 then raise exception 'TEMPLATE_NAME_REQUIRED'; end if;
  if jsonb_typeof(p_group_definition)<>'object' then raise exception 'INVALID_OPTION_TEMPLATE'; end if;
  v_group_title:=nullif(trim(p_group_definition->>'title'),'');
  v_selection:=p_group_definition->>'selection_type';
  v_required:=coalesce((p_group_definition->>'is_required')::boolean,false);
  v_min:=coalesce((p_group_definition->>'min_select')::integer,0);
  v_max:=coalesce((p_group_definition->>'max_select')::integer,1);
  if v_group_title is null then raise exception 'OPTION_GROUP_TITLE_REQUIRED'; end if;
  if v_selection not in ('single','multiple') then raise exception 'INVALID_OPTION_SELECTION_TYPE'; end if;
  if v_min<0 or v_max<1 or v_min>v_max then raise exception 'INVALID_OPTION_SELECTION_LIMITS'; end if;
  if v_selection='single' and v_max<>1 then raise exception 'SINGLE_SELECTION_MAX_MUST_BE_ONE'; end if;
  if v_required and v_min<1 then raise exception 'REQUIRED_OPTION_MINIMUM_MUST_BE_ONE'; end if;
  if jsonb_typeof(p_group_definition->'options')<>'array' then raise exception 'OPTION_TEMPLATE_OPTIONS_REQUIRED'; end if;
  for v_option in select value from jsonb_array_elements(p_group_definition->'options')
  loop
    v_count:=v_count+1;
    if length(trim(coalesce(v_option->>'name','')))<1 then raise exception 'OPTION_NAME_REQUIRED'; end if;
    if nullif(v_option->>'price_delta_mad','') is null then raise exception 'OPTION_PRICE_REQUIRED'; end if;
    if (v_option->>'price_delta_mad')::numeric<0 then raise exception 'INVALID_OPTION_PRICE'; end if;
  end loop;
  if v_count<1 or v_count>60 then raise exception 'OPTION_COUNT_OUT_OF_RANGE'; end if;

  insert into public.product_option_templates(name,description,group_definition,created_by,updated_by)
  values(trim(p_name),nullif(trim(coalesce(p_description,'')),''),p_group_definition,(select auth.uid()),(select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$create$;

create or replace function public.admin_update_product_option_template(
  p_template_id uuid,p_name text,p_description text,p_group_definition jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $update$
declare
  v_group_title text;
  v_selection text;
  v_required boolean;
  v_min integer;
  v_max integer;
  v_option jsonb;
  v_count integer:=0;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if length(trim(coalesce(p_name,'')))<2 then raise exception 'TEMPLATE_NAME_REQUIRED'; end if;
  if jsonb_typeof(p_group_definition)<>'object' then raise exception 'INVALID_OPTION_TEMPLATE'; end if;
  v_group_title:=nullif(trim(p_group_definition->>'title'),'');
  v_selection:=p_group_definition->>'selection_type';
  v_required:=coalesce((p_group_definition->>'is_required')::boolean,false);
  v_min:=coalesce((p_group_definition->>'min_select')::integer,0);
  v_max:=coalesce((p_group_definition->>'max_select')::integer,1);
  if v_group_title is null then raise exception 'OPTION_GROUP_TITLE_REQUIRED'; end if;
  if v_selection not in ('single','multiple') then raise exception 'INVALID_OPTION_SELECTION_TYPE'; end if;
  if v_min<0 or v_max<1 or v_min>v_max then raise exception 'INVALID_OPTION_SELECTION_LIMITS'; end if;
  if v_selection='single' and v_max<>1 then raise exception 'SINGLE_SELECTION_MAX_MUST_BE_ONE'; end if;
  if v_required and v_min<1 then raise exception 'REQUIRED_OPTION_MINIMUM_MUST_BE_ONE'; end if;
  if jsonb_typeof(p_group_definition->'options')<>'array' then raise exception 'OPTION_TEMPLATE_OPTIONS_REQUIRED'; end if;
  for v_option in select value from jsonb_array_elements(p_group_definition->'options')
  loop
    v_count:=v_count+1;
    if length(trim(coalesce(v_option->>'name','')))<1 then raise exception 'OPTION_NAME_REQUIRED'; end if;
    if nullif(v_option->>'price_delta_mad','') is null then raise exception 'OPTION_PRICE_REQUIRED'; end if;
    if (v_option->>'price_delta_mad')::numeric<0 then raise exception 'INVALID_OPTION_PRICE'; end if;
  end loop;
  if v_count<1 or v_count>60 then raise exception 'OPTION_COUNT_OUT_OF_RANGE'; end if;
  update public.product_option_templates
  set name=trim(p_name),description=nullif(trim(coalesce(p_description,'')),''),group_definition=p_group_definition,
      updated_by=(select auth.uid()),updated_at=now()
  where id=p_template_id;
  if not found then raise exception 'OPTION_TEMPLATE_NOT_FOUND'; end if;
end;
$update$;

create or replace function public.admin_apply_product_option_template(
  p_template_id uuid,p_product_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $apply$
declare
  v_template public.product_option_templates%rowtype;
  v_product_id uuid;
  v_group_id uuid;
  v_option jsonb;
  v_group jsonb;
  v_count integer:=0;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if coalesce(cardinality(p_product_ids),0)<1 or cardinality(p_product_ids)>200 then raise exception 'PRODUCT_SELECTION_REQUIRED'; end if;
  select * into v_template from public.product_option_templates where id=p_template_id;
  if not found then raise exception 'OPTION_TEMPLATE_NOT_FOUND'; end if;
  v_group:=v_template.group_definition;

  foreach v_product_id in array p_product_ids
  loop
    if not exists(select 1 from public.products where id=v_product_id) then raise exception 'PRODUCT_NOT_FOUND'; end if;
    insert into public.product_option_template_applications(template_id,product_id,applied_by)
    values(p_template_id,v_product_id,(select auth.uid()))
    on conflict(template_id,product_id) do nothing;
    if not found then continue; end if;

    if exists(
      select 1 from public.product_option_groups
      where product_id=v_product_id and lower(trim(title))=lower(trim(v_group->>'title'))
    ) then
      delete from public.product_option_template_applications
      where template_id=p_template_id and product_id=v_product_id;
      continue;
    end if;

    insert into public.product_option_groups(
      product_id,title,selection_type,is_required,min_select,max_select,display_order,is_active
    )
    values(
      v_product_id,trim(v_group->>'title'),v_group->>'selection_type',
      coalesce((v_group->>'is_required')::boolean,false),
      coalesce((v_group->>'min_select')::integer,0),
      coalesce((v_group->>'max_select')::integer,1),
      coalesce((v_group->>'display_order')::integer,0),true
    ) returning id into v_group_id;

    for v_option in select value from jsonb_array_elements(v_group->'options')
    loop
      insert into public.product_options(group_id,name,price_delta_mad,display_order,is_active)
      values(
        v_group_id,trim(v_option->>'name'),(v_option->>'price_delta_mad')::numeric,
        coalesce((v_option->>'display_order')::integer,0),
        coalesce((v_option->>'is_active')::boolean,true)
      );
    end loop;
    v_count:=v_count+1;
  end loop;
  return v_count;
end;
$apply$;

create or replace function public.admin_list_product_option_templates(p_limit integer default 100)
returns table(id uuid,name text,description text,group_definition jsonb,applied_products integer,updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $list$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  return query
  select t.id,t.name,t.description,t.group_definition,
         (select count(*)::integer from public.product_option_template_applications a where a.template_id=t.id),
         t.updated_at
  from public.product_option_templates t
  order by t.updated_at desc
  limit greatest(1,least(coalesce(p_limit,100),500));
end;
$list$;

revoke all on function public.admin_create_product_option_template(text,text,jsonb) from public,anon;
revoke all on function public.admin_update_product_option_template(uuid,text,text,jsonb) from public,anon;
revoke all on function public.admin_apply_product_option_template(uuid,uuid[]) from public,anon;
revoke all on function public.admin_list_product_option_templates(integer) from public,anon;
grant execute on function public.admin_create_product_option_template(text,text,jsonb) to authenticated;
grant execute on function public.admin_update_product_option_template(uuid,text,text,jsonb) to authenticated;
grant execute on function public.admin_apply_product_option_template(uuid,uuid[]) to authenticated;
grant execute on function public.admin_list_product_option_templates(integer) to authenticated;

drop trigger if exists audit_product_option_templates on public.product_option_templates;
create trigger audit_product_option_templates
after insert or update or delete on public.product_option_templates
for each row execute function private.audit_jib_price_change();

drop trigger if exists audit_product_option_template_applications on public.product_option_template_applications;
create trigger audit_product_option_template_applications
after insert or update or delete on public.product_option_template_applications
for each row execute function private.audit_jib_price_change();

drop trigger if exists audit_product_option_groups on public.product_option_groups;
create trigger audit_product_option_groups
after insert or update or delete on public.product_option_groups
for each row execute function private.audit_jib_price_change();

drop trigger if exists audit_product_options on public.product_options;
create trigger audit_product_options
after insert or update or delete on public.product_options
for each row execute function private.audit_jib_price_change();
