
-- Add a durable snapshot for approved catalog option selections and customer preparation/removal notes.
alter table public.catalog_order_request_items
  add column if not exists customizations jsonb not null default '{}'::jsonb;

comment on column public.catalog_order_request_items.customizations is
  'Validated catalog option draft selections and per-line customer preparation/removal note captured at request time.';

-- Publish only approved option drafts with a known price delta; expose final JIB prices separately from observed reference prices.
create or replace function public.get_customer_catalog()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;

  with store_rows as (
    select
      s.id,
      s.store_name,
      case when s.external_key like 'branch:%'
        then split_part(s.store_name, ' - ', 1)
        else s.store_name end as brand_name,
      lower(regexp_replace(
        case when s.external_key like 'branch:%'
          then split_part(s.store_name, ' - ', 1)
          else s.store_name end,
        '[^[:alnum:]]', '', 'g'
      )) as brand_key,
      s.category,s.city,s.area
    from public.catalog_import_stores s
    where s.approval_status = 'approved_for_import'
  ),
  branch_rows as (
    select
      b.id,b.import_store_id,sr.brand_name,sr.brand_key,
      coalesce(nullif(b.branch_name,''),sr.store_name) as branch_name,
      b.branch_type,b.address,coalesce(nullif(b.city,''),sr.city) as city,
      b.latitude,b.longitude,b.location_status,b.is_ready_for_order
    from public.catalog_import_branches b
    join store_rows sr on sr.id=b.import_store_id
    where b.approval_status='approved_for_import'
  ),
  product_rows as (
    select
      p.id,p.import_store_id,sr.brand_name,sr.brand_key,
      p.product_name,p.category,
      p.jib_price_mad::numeric(10,2) as price_mad,
      p.jib_price_mad::numeric(10,2) as jib_price_mad,
      p.observed_price_mad::numeric(10,2) as observed_price_mad,
      p.price_source_status,p.price_kind,p.source_url,
      case
        when p.image_rights_status in ('licensed','merchant_supplied')
          and p.image_rights_evidence ~ '^https://[^[:space:]]+$'
          and p.image_rights_verified_at is not null
          and p.image_url ~ '^https://[^[:space:]]+$'
        then p.image_url else null::text
      end as image_url,
      p.customization_status,
      row_number() over (
        partition by sr.brand_key,lower(regexp_replace(p.product_name,'[^[:alnum:]]','','g'))
        order by (p.jib_price_mad is not null) desc,
                 (p.observed_price_mad is not null) desc,
                 (p.approval_status='approved_for_import') desc,p.id
      ) as duplicate_rank
    from public.catalog_import_products p
    join store_rows sr on sr.id=p.import_store_id
  ),
  brand_rollup as (
    select
      sr.brand_key,max(sr.brand_name) as brand_name,
      min(sr.category) filter(where sr.category is not null) as category,
      min(sr.city) filter(where sr.city is not null) as city,
      min(sr.area) filter(where sr.area is not null) as area,
      count(distinct br.id)::integer as branch_count,
      count(distinct pr.id) filter(where pr.duplicate_rank=1)::integer as product_count
    from store_rows sr
    left join branch_rows br on br.brand_key=sr.brand_key
    left join product_rows pr on pr.brand_key=sr.brand_key
    group by sr.brand_key
  )
  select jsonb_build_object(
    'brands',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',brand_key,'name',brand_name,'category',category,'city',city,
        'area',area,'branch_count',branch_count,'product_count',product_count
      ) order by brand_name) from brand_rollup
    ),'[]'::jsonb),
    'branches',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',id,'brand_id',brand_key,'brand_name',brand_name,'name',branch_name,
        'branch_type',branch_type,'address',address,'city',city,
        'latitude',latitude,'longitude',longitude,'location_status',location_status,
        'has_confirmed_location',latitude is not null and longitude is not null and location_status='verified_coordinates',
        'is_orderable',coalesce(is_ready_for_order,false) and latitude is not null and longitude is not null
      ) order by brand_name,city,branch_name) from branch_rows
    ),'[]'::jsonb),
    'products',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',pr.id,'brand_id',pr.brand_key,'brand_name',pr.brand_name,'name',pr.product_name,
        'category',pr.category,'price_mad',pr.price_mad,'jib_price_mad',pr.jib_price_mad,
        'observed_price_mad',pr.observed_price_mad,'price_source_status',pr.price_source_status,
        'price_kind',pr.price_kind,'source_url',pr.source_url,'image_url',pr.image_url,
        'price_needs_confirmation',pr.jib_price_mad is null,
        'customization_status',pr.customization_status,'can_add_to_request',true,
        'product_option_groups',coalesce((
          select jsonb_agg(jsonb_build_object(
            'id',pr.id::text || ':' || grouped.group_key,
            'title',grouped.group_title,
            'selection_type',grouped.selection_type,
            'is_required',grouped.is_required,
            'min_select',grouped.min_select,
            'max_select',grouped.max_select,
            'display_order',grouped.display_order,
            'is_active',true,
            'product_options',coalesce((
              select jsonb_agg(jsonb_build_object(
                'id',draft.id::text,
                'name',draft.option_name,
                'price_delta_mad',draft.price_delta_mad,
                'display_order',draft.display_order,
                'is_active',true
              ) order by draft.display_order,draft.option_name)
              from public.catalog_import_option_drafts draft
              where draft.import_product_id=pr.id
                and draft.group_key=grouped.group_key
                and draft.review_status='approved'
                and draft.price_delta_mad is not null
            ),'[]'::jsonb)
          ) order by grouped.display_order,grouped.group_title)
          from (
            select
              draft.group_key,
              max(draft.group_title) as group_title,
              min(draft.selection_type) as selection_type,
              bool_or(draft.is_required) as is_required,
              max(draft.min_select) as min_select,
              max(draft.max_select) as max_select,
              min(draft.display_order) as display_order
            from public.catalog_import_option_drafts draft
            where draft.import_product_id=pr.id
              and draft.review_status='approved'
              and draft.price_delta_mad is not null
            group by draft.group_key
          ) grouped
        ),'[]'::jsonb)
      ) order by pr.brand_name,pr.category nulls last,pr.product_name)
      from product_rows pr where pr.duplicate_rank=1
    ),'[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

-- The request remains preliminary unless the final JIB price and branch are confirmed.
-- Selected options are validated against reviewed drafts, and free-text removals stay attached to that product line.
create or replace function public.create_customer_catalog_request(
  p_customer_phone text,
  p_delivery_address text,
  p_delivery_city text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_import_branch_id uuid,
  p_items jsonb,
  p_customer_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_order_id uuid;
  v_item jsonb;
  v_product public.catalog_import_products%rowtype;
  v_store public.catalog_import_stores%rowtype;
  v_branch public.catalog_import_branches%rowtype;
  v_qty integer;
  v_unit_price numeric(10,2);
  v_customization_total numeric(10,2);
  v_known_subtotal numeric(10,2) := 0;
  v_price_pending boolean := false;
  v_brand_key text := null;
  v_current_brand_key text;
  v_branch_required boolean := true;
  v_status text;
  v_option_count integer;
  v_distinct_option_count integer;
  v_option_match_count integer;
  v_selected_count integer;
  v_option_snapshot jsonb;
  v_preparation_note text;
  v_group record;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(coalesce(p_customer_phone,''))) < 8
     or translate(p_customer_phone,'+0123456789 ()-','') <> '' then
    raise exception 'CUSTOMER_PHONE_REQUIRED';
  end if;
  if length(trim(coalesce(p_delivery_address,''))) < 8 then
    raise exception 'DELIVERY_ADDRESS_REQUIRED';
  end if;
  if length(trim(coalesce(p_delivery_city,''))) < 2 then
    raise exception 'DELIVERY_CITY_REQUIRED';
  end if;
  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_DELIVERY_LOCATION_REQUIRED';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 50 then
    raise exception 'INVALID_ORDER_ITEMS';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 50 then
      raise exception 'INVALID_ITEM_QUANTITY';
    end if;

    select p.* into v_product
    from public.catalog_import_products p
    join public.catalog_import_stores s on s.id = p.import_store_id
    where p.id = (v_item->>'product_id')::uuid
      and s.approval_status = 'approved_for_import'
      and p.approval_status in ('approved_for_import','pending')
    for share of p, s;
    if not found then raise exception 'CATALOG_PRODUCT_NOT_ORDERABLE'; end if;

    select * into v_store
    from public.catalog_import_stores s
    where s.id = v_product.import_store_id
      and s.approval_status = 'approved_for_import'
    for share;
    if not found then raise exception 'CATALOG_STORE_NOT_AVAILABLE'; end if;

    v_current_brand_key := lower(regexp_replace(
      case when v_store.external_key like 'branch:%'
        then split_part(v_store.store_name, ' - ', 1)
        else v_store.store_name end,
      '[^[:alnum:]]', '', 'g'
    ));
    if v_brand_key is null then
      v_brand_key := v_current_brand_key;
    elsif v_brand_key <> v_current_brand_key then
      raise exception 'ONE_BRAND_PER_ORDER';
    end if;

    if jsonb_typeof(coalesce(v_item->'option_draft_ids','[]'::jsonb)) is distinct from 'array' then
      raise exception 'INVALID_PRODUCT_OPTION_SELECTION';
    end if;
    select count(*)::integer,count(distinct value)::integer
      into v_option_count,v_distinct_option_count
    from jsonb_array_elements_text(coalesce(v_item->'option_draft_ids','[]'::jsonb)) as selected(value);
    if v_option_count > 10 or v_option_count <> v_distinct_option_count then
      raise exception 'INVALID_PRODUCT_OPTION_SELECTION';
    end if;
    select count(*)::integer into v_option_match_count
    from public.catalog_import_option_drafts d
    where d.import_product_id=v_product.id
      and d.id::text in (
        select value from jsonb_array_elements_text(coalesce(v_item->'option_draft_ids','[]'::jsonb))
      )
      and d.review_status='approved'
      and d.price_delta_mad is not null;
    if v_option_match_count <> v_option_count then
      raise exception 'INVALID_PRODUCT_OPTION';
    end if;

    for v_group in
      select d.group_key,
             max(d.min_select)::integer as min_select,
             max(d.max_select)::integer as max_select,
             bool_or(d.is_required) as is_required
      from public.catalog_import_option_drafts d
      where d.import_product_id=v_product.id
        and d.review_status='approved'
        and d.price_delta_mad is not null
      group by d.group_key
    loop
      select count(*)::integer into v_selected_count
      from public.catalog_import_option_drafts d
      where d.import_product_id=v_product.id
        and d.group_key=v_group.group_key
        and d.review_status='approved'
        and d.price_delta_mad is not null
        and d.id::text in (
          select value from jsonb_array_elements_text(coalesce(v_item->'option_draft_ids','[]'::jsonb))
        );
      if v_selected_count < greatest(coalesce(v_group.min_select,0),case when v_group.is_required then 1 else 0 end)
         or v_selected_count > greatest(coalesce(v_group.max_select,1),1) then
        raise exception 'INVALID_PRODUCT_OPTION_SELECTION';
      end if;
    end loop;
  end loop;

  if p_import_branch_id is not null then
    select b.* into v_branch
    from public.catalog_import_branches b
    where b.id = p_import_branch_id
      and b.approval_status = 'approved_for_import'
    for share;
    if not found then raise exception 'CATALOG_BRANCH_NOT_AVAILABLE'; end if;

    select * into v_store
    from public.catalog_import_stores s
    where s.id = v_branch.import_store_id
      and s.approval_status = 'approved_for_import'
    for share;
    if not found then raise exception 'CATALOG_BRANCH_STORE_NOT_AVAILABLE'; end if;

    v_current_brand_key := lower(regexp_replace(
      case when v_store.external_key like 'branch:%'
        then split_part(v_store.store_name, ' - ', 1)
        else v_store.store_name end,
      '[^[:alnum:]]', '', 'g'
    ));
    if v_brand_key <> v_current_brand_key then
      raise exception 'CATALOG_BRANCH_BRAND_MISMATCH';
    end if;
    v_branch_required := not coalesce(v_branch.is_ready_for_order, false)
      or v_branch.latitude is null or v_branch.longitude is null
      or coalesce(v_branch.consent_status,'') <> 'documented';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select p.* into v_product
    from public.catalog_import_products p
    where p.id = (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_unit_price := v_product.jib_price_mad;
    select coalesce(sum(d.price_delta_mad),0)::numeric(10,2)
      into v_customization_total
    from public.catalog_import_option_drafts d
    where d.import_product_id=v_product.id
      and d.id::text in (
        select value from jsonb_array_elements_text(coalesce(v_item->'option_draft_ids','[]'::jsonb))
      )
      and d.review_status='approved'
      and d.price_delta_mad is not null;
    if v_unit_price is null or v_unit_price <= 0 then
      v_price_pending := true;
    else
      v_known_subtotal := v_known_subtotal + (v_unit_price + v_customization_total) * v_qty;
    end if;
  end loop;

  v_status := case
    when v_price_pending then 'price_pending'
    when v_branch_required then 'branch_confirmation_required'
    else 'awaiting_manager_confirmation'
  end;

  select s.* into v_store
  from public.catalog_import_stores s
  join public.catalog_import_products p on p.import_store_id = s.id
  where p.id = (p_items->0->>'product_id')::uuid;

  insert into public.catalog_order_requests(
    customer_id, customer_phone, delivery_address, delivery_city,
    customer_latitude, customer_longitude, import_store_id, import_branch_id,
    brand_name_snapshot, branch_name_snapshot, status,
    price_confirmation_required, branch_confirmation_required,
    known_subtotal_mad, customer_note
  )
  values(
    v_user, trim(p_customer_phone), trim(p_delivery_address), trim(p_delivery_city),
    p_customer_latitude, p_customer_longitude, v_store.id, p_import_branch_id,
    case when v_store.external_key like 'branch:%'
      then split_part(v_store.store_name, ' - ', 1)
      else v_store.store_name end,
    case when p_import_branch_id is not null then v_branch.branch_name end,
    v_status, v_price_pending, v_branch_required,
    case when v_price_pending then null else v_known_subtotal end,
    nullif(left(trim(coalesce(p_customer_note,'')),500), '')
  )
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select p.* into v_product
    from public.catalog_import_products p
    where p.id = (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_unit_price := v_product.jib_price_mad;

    select coalesce(sum(d.price_delta_mad),0)::numeric(10,2)
      into v_customization_total
    from public.catalog_import_option_drafts d
    where d.import_product_id=v_product.id
      and d.id::text in (
        select value from jsonb_array_elements_text(coalesce(v_item->'option_draft_ids','[]'::jsonb))
      )
      and d.review_status='approved'
      and d.price_delta_mad is not null;

    select coalesce(jsonb_agg(jsonb_build_object(
      'option_id',d.id,
      'group_key',d.group_key,
      'group_title',d.group_title,
      'option_name',d.option_name,
      'price_delta_mad',d.price_delta_mad
    ) order by d.display_order,d.option_name),'[]'::jsonb)
      into v_option_snapshot
    from public.catalog_import_option_drafts d
    where d.import_product_id=v_product.id
      and d.id::text in (
        select value from jsonb_array_elements_text(coalesce(v_item->'option_draft_ids','[]'::jsonb))
      )
      and d.review_status='approved'
      and d.price_delta_mad is not null;

    v_preparation_note := left(trim(coalesce(v_item->>'preparation_note','')),300);

    insert into public.catalog_order_request_items(
      request_id, import_product_id, product_name_snapshot,
      unit_price_mad, quantity, line_total_mad, price_pending, customizations
    )
    values(
      v_order_id, v_product.id, v_product.product_name,
      case when v_unit_price > 0 then v_unit_price + v_customization_total else null end,
      v_qty,
      case when v_unit_price > 0 then (v_unit_price + v_customization_total) * v_qty else null end,
      v_unit_price is null or v_unit_price <= 0,
      jsonb_build_object(
        'selected_options',v_option_snapshot,
        'customization_total_mad',v_customization_total,
        'preparation_note',nullif(v_preparation_note,''),
        'base_jib_price_mad',v_unit_price,
        'reference_price_only',v_unit_price is null and v_product.observed_price_mad is not null
      )
    );
  end loop;

  return v_order_id;
end;
$function$;

-- Publish the actual Marjane El Menzeh position; it remains directory-only until the existing order-readiness gates are met.
update public.catalog_import_branches
set latitude=33.85723,
    longitude=-6.85751,
    maps_url='https://www.google.com/maps/search/?api=1&query=33.85723%2C-6.85751',
    maps_url_type='place_pin',
    location_status='verified_coordinates',
    source_url='https://mapcarta.com/N13695499442',
    source_type='third_party_directory',
    notes=concat_ws(E'\n',nullif(notes,''),'Coordinates matched to OpenStreetMap/Mapcarta retail node N13695499442 for Marjane Market El Menzeh; order readiness and merchant consent were not changed.')
where id='fa596b6f-7857-40aa-9e1c-58e94ca78eb0';

-- Add the official Pizza Hut El Menzeh / Green Land listing as a directory branch only; no coordinates or trading approval are invented.
insert into public.catalog_import_branches(
  batch_id,import_store_id,branch_name,branch_type,address,city,
  maps_url,maps_url_type,hours_status,source_url,source_type,
  location_status,approval_status,consent_status,notes
)
select
  s.batch_id,s.id,'El Menzeh — Green Land','physical',
  'Green Land, El Menzeh, Témara','Témara',
  'https://www.google.com/maps/search/?api=1&query=Pizza%20Hut%20El%20Menzeh%20Green%20Land%20Temara%20Morocco',
  'search_query','unknown','https://pizzahut.ma/en/store-locations','official_brand_site',
  'address_only','approved_for_import','owner_attested',
  'Official Pizza Hut Morocco store locator lists El Menzeh (Temara), Teamara El Menzeh Green Land. Coordinates and branch-specific trading consent remain unverified; directory listing only.'
from public.catalog_import_stores s
where s.id='7e3a4320-bd18-4283-915f-65d00073fbb6'
  and not exists (
    select 1 from public.catalog_import_branches b
    where b.import_store_id=s.id
      and lower(b.branch_name) like '%menzeh%'
  );
