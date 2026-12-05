-- Product option groups and immutable order customization snapshots.
create table if not exists public.product_option_groups (
 id uuid primary key default gen_random_uuid(),
 product_id uuid not null references public.products(id) on delete cascade,
 title text not null check(length(trim(title)) between 1 and 80),
 selection_type text not null default 'single' check(selection_type in ('single','multiple')),
 is_required boolean not null default false,
 min_select integer not null default 0 check(min_select between 0 and 20),
 max_select integer not null default 1 check(max_select between 1 and 20),
 display_order integer not null default 0,
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(min_select<=max_select),
 check((selection_type='single' and max_select=1) or selection_type='multiple')
);
create table if not exists public.product_options (
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.product_option_groups(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),
 price_delta_mad numeric(10,2) not null default 0 check(price_delta_mad>=0),
 display_order integer not null default 0,
 is_active boolean not null default true,
 created_at timestamptz not null default now()
);
create index if not exists product_option_groups_product_idx on public.product_option_groups(product_id,is_active,display_order);
create index if not exists product_options_group_idx on public.product_options(group_id,is_active,display_order);
alter table public.order_items add column if not exists customization_snapshot jsonb not null default '[]'::jsonb,
 add column if not exists customization_total_mad numeric(10,2) not null default 0 check(customization_total_mad>=0);
alter table public.product_option_groups enable row level security;
alter table public.product_options enable row level security;
create policy "Public can view active options for approved products" on public.product_option_groups
 for select to anon,authenticated using(is_active=true and exists(select 1 from public.products p where p.id=product_id and p.status='approved' and p.is_available=true));
create policy "Public can view options for active groups" on public.product_options
 for select to anon,authenticated using(is_active=true and exists(select 1 from public.product_option_groups g join public.products p on p.id=g.product_id where g.id=group_id and g.is_active=true and p.status='approved' and p.is_available=true));
create policy "Admins manage product option groups" on public.product_option_groups for all to authenticated
 using((select private.is_admin())) with check((select private.is_admin()));
create policy "Admins manage product options" on public.product_options for all to authenticated
 using((select private.is_admin())) with check((select private.is_admin()));
grant select on public.product_option_groups,public.product_options to anon,authenticated;
grant insert,update,delete on public.product_option_groups,public.product_options to authenticated;
grant all on public.product_option_groups,public.product_options to service_role;

create or replace function public.create_order(p_branch_id uuid,p_delivery_address text,p_customer_latitude double precision,p_customer_longitude double precision,p_expected_delivery_fee numeric,p_items jsonb)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid := (select auth.uid()); v_customer_phone text; v_branch public.store_branches%rowtype;
 v_product public.products%rowtype; v_item jsonb; v_product_id uuid; v_qty integer; v_option_ids uuid[];
 v_selected_count integer; v_group record; v_subtotal numeric(10,2):=0; v_delivery_fee numeric(10,2);
 v_total numeric(10,2); v_distance numeric(8,2); v_courier_fee numeric(10,2); v_order_id uuid;
 v_customization_total numeric(10,2); v_customization_snapshot jsonb; v_base_price numeric(10,2);
begin
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 select nullif(trim(p.phone),'') into v_customer_phone from public.profiles p where p.id=v_user;
 if v_customer_phone is null or length(v_customer_phone)<8 or translate(v_customer_phone,'+0123456789 ()-','')<>'' then raise exception 'CUSTOMER_PHONE_REQUIRED'; end if;
 if length(trim(coalesce(p_delivery_address,'')))<8 then raise exception 'DELIVERY_ADDRESS_REQUIRED'; end if;
 if p_customer_latitude is null or p_customer_longitude is null or p_customer_latitude not between -90 and 90 or p_customer_longitude not between -180 and 180 then raise exception 'VALID_DELIVERY_LOCATION_REQUIRED'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then raise exception 'INVALID_ORDER_ITEMS'; end if;
 select b.* into v_branch from public.store_branches b join public.stores s on s.id=b.store_id
 where b.id=p_branch_id and b.status='approved' and public.is_branch_open_now(b.id) and s.status='approved' for share of b,s;
 if not found then raise exception 'BRANCH_NOT_AVAILABLE'; end if;
 select customer_delivery_fee_mad into v_delivery_fee from public.delivery_settings where singleton=true and delivery_fee_enabled=true;
 if not found then raise exception 'DELIVERY_PRICING_NOT_CONFIGURED'; end if;
 if p_expected_delivery_fee is null or p_expected_delivery_fee<>v_delivery_fee then raise exception 'DELIVERY_FEE_CHANGED'; end if;
 v_distance:=round((6371*2*asin(least(1,sqrt(power(sin(radians((p_customer_latitude-v_branch.latitude)/2)),2)+cos(radians(v_branch.latitude))*cos(radians(p_customer_latitude))*power(sin(radians((p_customer_longitude-v_branch.longitude)/2)),2)))) )::numeric,2);
 v_courier_fee:=case when v_distance<=6 then 10 when v_distance<=11 then 20 when v_distance<=15 then 25 else 30 end;
 insert into public.orders(customer_id,customer_phone,store_id,branch_id,status,payment_method,payment_status,delivery_address,customer_latitude,customer_longitude,estimated_distance_km,subtotal_mad,delivery_fee_mad,total_mad,courier_fee_mad)
 values(v_user,v_customer_phone,v_branch.store_id,v_branch.id,'placed','cash_on_delivery','pending',trim(p_delivery_address),p_customer_latitude,p_customer_longitude,v_distance,0,v_delivery_fee,0,v_courier_fee) returning id into v_order_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_product_id:=(v_item->>'product_id')::uuid; v_qty:=(v_item->>'quantity')::integer;
  if v_qty is null or v_qty<1 or v_qty>50 then raise exception 'INVALID_ITEM_QUANTITY'; end if;
  select * into v_product from public.products p where p.id=v_product_id and p.store_id=v_branch.store_id and p.status='approved' and p.is_available=true for share;
  if not found then raise exception 'PRODUCT_NOT_AVAILABLE'; end if;
  if v_item->>'expected_price_mad' is null or (v_item->>'expected_price_mad')::numeric<>v_product.price_mad then raise exception 'PRICE_CHANGED'; end if;
  v_option_ids:=array[]::uuid[];
  if v_item?'option_ids' then
   if jsonb_typeof(v_item->'option_ids') is distinct from 'array' or jsonb_array_length(v_item->'option_ids')>40 then raise exception 'INVALID_PRODUCT_OPTIONS'; end if;
   select coalesce(array_agg(distinct value::uuid),array[]::uuid[]) into v_option_ids from jsonb_array_elements_text(v_item->'option_ids');
   if cardinality(v_option_ids)<>jsonb_array_length(v_item->'option_ids') then raise exception 'DUPLICATE_PRODUCT_OPTIONS'; end if;
  end if;
  if exists(select 1 from unnest(v_option_ids) selected(id) left join public.product_options o on o.id=selected.id and o.is_active=true left join public.product_option_groups g on g.id=o.group_id where o.id is null or g.product_id<>v_product.id or g.is_active=false) then raise exception 'INVALID_PRODUCT_OPTIONS'; end if;
  for v_group in select g.id,g.min_select,g.max_select,g.is_required from public.product_option_groups g where g.product_id=v_product.id and g.is_active=true loop
   select count(*) into v_selected_count from public.product_options o where o.group_id=v_group.id and o.is_active=true and o.id=any(v_option_ids);
   if v_selected_count<greatest(v_group.min_select,case when v_group.is_required then 1 else 0 end) or v_selected_count>v_group.max_select then raise exception 'PRODUCT_OPTION_SELECTION_INVALID'; end if;
  end loop;
  select coalesce(sum(o.price_delta_mad),0)::numeric(10,2),coalesce(jsonb_agg(jsonb_build_object('group_id',g.id,'group_name',g.title,'option_id',o.id,'option_name',o.name,'price_delta_mad',o.price_delta_mad) order by g.display_order,o.display_order),'[]'::jsonb)
  into v_customization_total,v_customization_snapshot from public.product_options o join public.product_option_groups g on g.id=o.group_id
  where o.id=any(v_option_ids) and o.is_active=true and g.product_id=v_product.id and g.is_active=true;
  v_base_price:=v_product.price_mad+v_customization_total;
  insert into public.order_items(order_id,product_id,product_name_snapshot,unit_price_mad,quantity,line_total_mad,customization_snapshot,customization_total_mad)
  values(v_order_id,v_product.id,v_product.name,v_base_price,v_qty,v_base_price*v_qty,v_customization_snapshot,v_customization_total);
  v_subtotal:=v_subtotal+(v_base_price*v_qty);
 end loop;
 v_total:=v_subtotal+v_delivery_fee; update public.orders set subtotal_mad=v_subtotal,total_mad=v_total where id=v_order_id;
 return v_order_id;
end;
$function$;
revoke all on function public.create_order(uuid,text,double precision,double precision,numeric,jsonb) from public,anon;
grant execute on function public.create_order(uuid,text,double precision,double precision,numeric,jsonb) to authenticated;
