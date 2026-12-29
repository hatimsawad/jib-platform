-- JIB customer catalog integration. Test database only; no production migration.
create or replace function private.has_customer_visible_branch(p_store_id uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select exists(select 1 from public.store_branches b where b.store_id=p_store_id and b.status='approved' and b.customer_visible is true);
$function$;
revoke all on function private.has_customer_visible_branch(uuid) from public;
grant execute on function private.has_customer_visible_branch(uuid) to anon,authenticated;

drop policy if exists stores_read_anon_approved on public.stores;
create policy stores_read_anon_approved on public.stores for select to anon
using(status='approved' and (select private.has_customer_visible_branch(stores.id)));
drop policy if exists stores_read_authenticated_members on public.stores;
create policy stores_read_authenticated_members on public.stores for select to authenticated
using((status='approved' and (select private.has_customer_visible_branch(stores.id))) or owner_id=(select auth.uid()) or (select private.is_store_member(stores.id)) or (select private.is_admin()));
drop policy if exists products_read_anon_approved on public.products;
create policy products_read_anon_approved on public.products for select to anon
using(status='approved' and is_available is true and (select private.has_customer_visible_branch(products.store_id)));
drop policy if exists products_read_authenticated_members on public.products;
create policy products_read_authenticated_members on public.products for select to authenticated
using((status='approved' and is_available is true and (select private.has_customer_visible_branch(products.store_id))) or (select private.is_store_member(products.store_id)) or (select private.is_admin()));

create or replace function public.get_customer_catalog()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_user uuid := (select auth.uid()); v_result jsonb;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  with store_rows as (
    select s.id,s.store_name,
      case when s.external_key like 'branch:%' then split_part(s.store_name,' - ',1) else s.store_name end as brand_name,
      lower(regexp_replace(case when s.external_key like 'branch:%' then split_part(s.store_name,' - ',1) else s.store_name end,'[^[:alnum:]]','','g')) as brand_key,
      s.category,s.city,s.area
    from public.catalog_import_stores s where s.approval_status='approved_for_import'
  ), branch_rows as (
    select b.id,b.import_store_id,sr.brand_name,sr.brand_key,
      coalesce(nullif(b.branch_name,''),sr.store_name) as branch_name,b.branch_type,b.address,
      coalesce(nullif(b.city,''),sr.city) as city,b.latitude,b.longitude,b.location_status,b.is_ready_for_order
    from public.catalog_import_branches b join store_rows sr on sr.id=b.import_store_id
    where b.approval_status='approved_for_import'
  ), product_rows as (
    select p.id,p.import_store_id,sr.brand_name,sr.brand_key,p.product_name,p.category,
      coalesce(p.jib_price_mad,p.observed_price_mad)::numeric(10,2) as price_mad,
      case when p.image_rights_status in ('licensed','merchant_supplied')
        and p.image_rights_evidence ~ '^https://[^[:space:]]+$'
        and p.image_rights_verified_at is not null and p.image_rights_verified_by is not null
        and p.image_url ~ '^https://[^[:space:]]+$' then p.image_url else null::text end as image_url,
      p.customization_status,
      row_number() over(partition by sr.brand_key,lower(regexp_replace(p.product_name,'[^[:alnum:]]','','g'))
        order by (coalesce(p.jib_price_mad,p.observed_price_mad) is not null) desc,
                 (p.approval_status='approved_for_import') desc,p.id) as duplicate_rank
    from public.catalog_import_products p join store_rows sr on sr.id=p.import_store_id
  ), brand_rollup as (
    select sr.brand_key,max(sr.brand_name) as brand_name,
      min(sr.category) filter(where sr.category is not null) as category,
      min(sr.city) filter(where sr.city is not null) as city,min(sr.area) filter(where sr.area is not null) as area,
      count(distinct br.id)::integer as branch_count,
      count(distinct pr.id) filter(where pr.duplicate_rank=1)::integer as product_count
    from store_rows sr left join branch_rows br on br.brand_key=sr.brand_key
    left join product_rows pr on pr.brand_key=sr.brand_key group by sr.brand_key
  )
  select jsonb_build_object(
    'brands',coalesce((select jsonb_agg(jsonb_build_object('id',brand_key,'name',brand_name,'category',category,'city',city,'area',area,'branch_count',branch_count,'product_count',product_count) order by brand_name) from brand_rollup),'[]'::jsonb),
    'branches',coalesce((select jsonb_agg(jsonb_build_object('id',id,'brand_id',brand_key,'brand_name',brand_name,'name',branch_name,'branch_type',branch_type,'address',address,'city',city,'latitude',latitude,'longitude',longitude,'location_status',location_status,'has_confirmed_location',latitude is not null and longitude is not null and location_status='confirmed','is_orderable',coalesce(is_ready_for_order,false) and latitude is not null and longitude is not null) order by brand_name,city,branch_name) from branch_rows),'[]'::jsonb),
    'products',coalesce((select jsonb_agg(jsonb_build_object('id',id,'brand_id',brand_key,'brand_name',brand_name,'name',product_name,'category',category,'price_mad',price_mad,'image_url',image_url,'price_needs_confirmation',price_mad is null,'customization_status',customization_status,'can_add_to_request',true) order by brand_name,category nulls last,product_name) from product_rows where duplicate_rank=1),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$function$;
revoke all on function public.get_customer_catalog() from public,anon;
grant execute on function public.get_customer_catalog() to authenticated;

create table if not exists public.catalog_order_requests(
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete restrict,
  customer_phone text not null,delivery_address text not null,delivery_city text not null default 'Rabat',
  customer_latitude double precision not null,customer_longitude double precision not null,
  import_store_id uuid not null references public.catalog_import_stores(id) on delete restrict,
  import_branch_id uuid null references public.catalog_import_branches(id) on delete restrict,
  brand_name_snapshot text not null,branch_name_snapshot text null,
  status text not null default 'awaiting_manager_confirmation' check(status in ('awaiting_manager_confirmation','price_pending','branch_confirmation_required','cancelled','completed')),
  price_confirmation_required boolean not null default false,branch_confirmation_required boolean not null default true,
  known_subtotal_mad numeric(10,2) null,customer_note text null,
  created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
  constraint catalog_order_requests_customer_coordinates_valid check(customer_latitude between -90 and 90 and customer_longitude between -180 and 180)
);
create table if not exists public.catalog_order_request_items(
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.catalog_order_requests(id) on delete cascade,
  import_product_id uuid not null references public.catalog_import_products(id) on delete restrict,
  product_name_snapshot text not null,unit_price_mad numeric(10,2) null,
  quantity integer not null check(quantity between 1 and 50),line_total_mad numeric(10,2) null,
  price_pending boolean not null default false,created_at timestamptz not null default now(),
  constraint catalog_order_request_items_price_valid check(unit_price_mad is null or unit_price_mad>0),
  constraint catalog_order_request_items_line_valid check(line_total_mad is null or line_total_mad>0),
  constraint catalog_order_request_items_price_pair check((unit_price_mad is null and line_total_mad is null and price_pending) or (unit_price_mad is not null and line_total_mad is not null and not price_pending))
);
create index if not exists catalog_order_requests_customer_created_idx on public.catalog_order_requests(customer_id,created_at desc);
create index if not exists catalog_order_requests_status_created_idx on public.catalog_order_requests(status,created_at desc);
create index if not exists catalog_order_request_items_request_idx on public.catalog_order_request_items(request_id);
alter table public.catalog_order_requests enable row level security;
alter table public.catalog_order_request_items enable row level security;
drop policy if exists catalog_order_requests_read_owner_or_admin on public.catalog_order_requests;
create policy catalog_order_requests_read_owner_or_admin on public.catalog_order_requests for select to authenticated using(customer_id=(select auth.uid()) or (select private.is_admin()));
drop policy if exists catalog_order_request_items_read_owner_or_admin on public.catalog_order_request_items;
create policy catalog_order_request_items_read_owner_or_admin on public.catalog_order_request_items for select to authenticated using(exists(select 1 from public.catalog_order_requests r where r.id=catalog_order_request_items.request_id and (r.customer_id=(select auth.uid()) or (select private.is_admin()))));
revoke all on public.catalog_order_requests from anon,authenticated;
revoke all on public.catalog_order_request_items from anon,authenticated;
grant select on public.catalog_order_requests to authenticated;
grant select on public.catalog_order_request_items to authenticated;

create or replace function public.create_customer_catalog_request(
  p_customer_phone text,p_delivery_address text,p_delivery_city text,
  p_customer_latitude double precision,p_customer_longitude double precision,
  p_import_branch_id uuid,p_items jsonb,p_customer_note text default null
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare
  v_user uuid := (select auth.uid());v_order_id uuid;v_item jsonb;
  v_product public.catalog_import_products%rowtype;v_store public.catalog_import_stores%rowtype;
  v_branch public.catalog_import_branches%rowtype;v_qty integer;v_unit_price numeric(10,2);
  v_known_subtotal numeric(10,2):=0;v_price_pending boolean:=false;v_brand_key text:=null;
  v_current_brand_key text;v_branch_required boolean:=true;v_status text;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_customer_phone,'')))<8 or translate(p_customer_phone,'+0123456789 ()-','')<>'' then raise exception 'CUSTOMER_PHONE_REQUIRED'; end if;
  if length(trim(coalesce(p_delivery_address,'')))<8 then raise exception 'DELIVERY_ADDRESS_REQUIRED'; end if;
  if length(trim(coalesce(p_delivery_city,'')))<2 then raise exception 'DELIVERY_CITY_REQUIRED'; end if;
  if p_customer_latitude is null or p_customer_longitude is null or p_customer_latitude not between -90 and 90 or p_customer_longitude not between -180 and 180 then raise exception 'VALID_DELIVERY_LOCATION_REQUIRED'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then raise exception 'INVALID_ORDER_ITEMS'; end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty:=(v_item->>'quantity')::integer;
    if v_qty is null or v_qty<1 or v_qty>50 then raise exception 'INVALID_ITEM_QUANTITY'; end if;
    select p.* into v_product from public.catalog_import_products p
      join public.catalog_import_stores s on s.id=p.import_store_id
      where p.id=(v_item->>'product_id')::uuid and s.approval_status='approved_for_import'
      and p.approval_status in ('approved_for_import','pending') for share of p,s;
    if not found then raise exception 'CATALOG_PRODUCT_NOT_ORDERABLE'; end if;
    select * into v_store from public.catalog_import_stores s where s.id=v_product.import_store_id and s.approval_status='approved_for_import' for share;
    if not found then raise exception 'CATALOG_STORE_NOT_AVAILABLE'; end if;
    v_current_brand_key:=lower(regexp_replace(case when v_store.external_key like 'branch:%' then split_part(v_store.store_name,' - ',1) else v_store.store_name end,'[^[:alnum:]]','','g'));
    if v_brand_key is null then v_brand_key:=v_current_brand_key; elsif v_brand_key<>v_current_brand_key then raise exception 'ONE_BRAND_PER_ORDER'; end if;
  end loop;

  if p_import_branch_id is not null then
    select b.* into v_branch from public.catalog_import_branches b where b.id=p_import_branch_id and b.approval_status='approved_for_import' for share;
    if not found then raise exception 'CATALOG_BRANCH_NOT_AVAILABLE'; end if;
    select * into v_store from public.catalog_import_stores s where s.id=v_branch.import_store_id and s.approval_status='approved_for_import' for share;
    if not found then raise exception 'CATALOG_BRANCH_STORE_NOT_AVAILABLE'; end if;
    v_current_brand_key:=lower(regexp_replace(case when v_store.external_key like 'branch:%' then split_part(v_store.store_name,' - ',1) else v_store.store_name end,'[^[:alnum:]]','','g'));
    if v_brand_key<>v_current_brand_key then raise exception 'CATALOG_BRANCH_BRAND_MISMATCH'; end if;
    v_branch_required:=not coalesce(v_branch.is_ready_for_order,false) or v_branch.latitude is null or v_branch.longitude is null or coalesce(v_branch.consent_status,'') not in ('verified','approved','consented');
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select p.* into v_product from public.catalog_import_products p where p.id=(v_item->>'product_id')::uuid;
    v_qty:=(v_item->>'quantity')::integer;v_unit_price:=coalesce(v_product.jib_price_mad,v_product.observed_price_mad);
    if v_unit_price is null or v_unit_price<=0 then v_price_pending:=true; else v_known_subtotal:=v_known_subtotal+v_unit_price*v_qty; end if;
  end loop;
  v_status:=case when v_price_pending then 'price_pending' when v_branch_required then 'branch_confirmation_required' else 'awaiting_manager_confirmation' end;
  select s.* into v_store from public.catalog_import_stores s join public.catalog_import_products p on p.import_store_id=s.id where p.id=(p_items->0->>'product_id')::uuid;

  insert into public.catalog_order_requests(customer_id,customer_phone,delivery_address,delivery_city,customer_latitude,customer_longitude,import_store_id,import_branch_id,brand_name_snapshot,branch_name_snapshot,status,price_confirmation_required,branch_confirmation_required,known_subtotal_mad,customer_note)
  values(v_user,trim(p_customer_phone),trim(p_delivery_address),trim(p_delivery_city),p_customer_latitude,p_customer_longitude,v_store.id,p_import_branch_id,
    case when v_store.external_key like 'branch:%' then split_part(v_store.store_name,' - ',1) else v_store.store_name end,
    case when p_import_branch_id is not null then v_branch.branch_name end,v_status,v_price_pending,v_branch_required,
    case when v_price_pending then null else v_known_subtotal end,nullif(trim(coalesce(p_customer_note,'')),''))
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select p.* into v_product from public.catalog_import_products p where p.id=(v_item->>'product_id')::uuid;
    v_qty:=(v_item->>'quantity')::integer;v_unit_price:=coalesce(v_product.jib_price_mad,v_product.observed_price_mad);
    insert into public.catalog_order_request_items(request_id,import_product_id,product_name_snapshot,unit_price_mad,quantity,line_total_mad,price_pending)
    values(v_order_id,v_product.id,v_product.product_name,case when v_unit_price>0 then v_unit_price else null end,v_qty,case when v_unit_price>0 then v_unit_price*v_qty else null end,v_unit_price is null or v_unit_price<=0);
  end loop;
  return v_order_id;
end;
$function$;
revoke all on function public.create_customer_catalog_request(text,text,text,double precision,double precision,uuid,jsonb,text) from public,anon;
grant execute on function public.create_customer_catalog_request(text,text,text,double precision,double precision,uuid,jsonb,text) to authenticated;
