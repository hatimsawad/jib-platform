-- Branch publication requires an explicit customer-visible toggle and consent/location evidence.
alter table public.store_branches
  add column if not exists maps_url text,
  add column if not exists location_source text
    check(location_source in ('gps','google_maps','manual','test_fixture')),
  add column if not exists consent_status text not null default 'unverified'
    check(consent_status in ('unverified','merchant_confirmed','documented','test_fixture')),
  add column if not exists consent_contact_name text,
  add column if not exists consent_contact_role text,
  add column if not exists consent_method text,
  add column if not exists consent_recorded_at timestamptz,
  add column if not exists consent_evidence_url text,
  add column if not exists customer_visible boolean not null default false,
  add column if not exists published_at timestamptz;

comment on column public.store_branches.customer_visible is
 'Explicit manager publication switch; branch must pass consent, location, hours and verified price checks before true.';
comment on column public.store_branches.consent_status is
 'Store/branch authorization evidence state; TEST fixture override is restricted to TEST-labelled records.';

drop policy if exists branches_read_public_anon on public.store_branches;
create policy branches_read_public_anon
on public.store_branches for select to anon
using(status='approved' and is_open is true and customer_visible is true and exists(
  select 1 from public.stores s where s.id=store_branches.store_id and s.status='approved'
));

drop policy if exists customer_directory_read_approved_open_branches_authenticated on public.store_branches;
create policy customer_directory_read_approved_open_branches_authenticated
on public.store_branches for select to authenticated
using(status='approved' and customer_visible is true);

drop function if exists public.get_nearby_branches(double precision,double precision,integer);
create function public.get_nearby_branches(
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_limit integer default 100
)
returns table(
  store_id uuid,
  store_name text,
  store_category text,
  store_description text,
  store_city text,
  store_logo_url text,
  branch_id uuid,
  branch_name text,
  branch_city text,
  branch_address text,
  distance_km numeric,
  is_open_now boolean,
  verified_product_count integer,
  has_verified_products boolean,
  opening_hours jsonb,
  hours_mode text,
  timezone text,
  availability_override text,
  maps_url text
)
language plpgsql
security definer
set search_path = ''
as $nearby$
begin
  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_CUSTOMER_LOCATION_REQUIRED';
  end if;

  return query
  select
    s.id,s.name,s.category,s.description,s.city,s.logo_url,
    b.id,b.name,b.city,b.address,
    round((
      6371*2*asin(least(1,sqrt(
        power(sin(radians((p_customer_latitude-b.latitude)/2)),2)+
        cos(radians(b.latitude))*cos(radians(p_customer_latitude))*
        power(sin(radians((p_customer_longitude-b.longitude)/2)),2)
      )))
    )::numeric,2),
    public.is_branch_open_now(b.id),
    (select count(distinct p.id)::integer
       from public.products p
       join public.price_snapshots ps
         on ps.product_id=p.id and ps.branch_id=b.id
        and ps.verification_status='verified' and ps.price_kind='exact'
       where p.store_id=s.id and p.status='approved' and p.is_available=true),
    exists(
      select 1 from public.products p
      join public.price_snapshots ps
        on ps.product_id=p.id and ps.branch_id=b.id
       and ps.verification_status='verified' and ps.price_kind='exact'
      where p.store_id=s.id and p.status='approved' and p.is_available=true
    ),
    b.opening_hours,b.hours_mode,b.timezone,b.availability_override,b.maps_url
  from public.stores s
  join public.store_branches b on b.store_id=s.id
  where s.status='approved'
    and b.status='approved'
    and b.customer_visible is true
    and b.latitude is not null
    and b.longitude is not null
  order by
    case when public.is_branch_open_now(b.id) then 0 else 1 end,
    11 asc
  limit greatest(1,least(coalesce(p_limit,100),300));
end;
$nearby$;

revoke all on function public.get_nearby_branches(double precision,double precision,integer) from public;
grant execute on function public.get_nearby_branches(double precision,double precision,integer) to anon,authenticated;

create or replace function public.admin_update_branch_profile(
  p_branch_id uuid,
  p_address text,
  p_city text,
  p_latitude double precision,
  p_longitude double precision,
  p_maps_url text,
  p_location_source text,
  p_hours_mode text,
  p_opening_hours jsonb,
  p_timezone text,
  p_consent_contact_name text,
  p_consent_contact_role text,
  p_consent_method text,
  p_consent_recorded_at timestamptz,
  p_consent_evidence_url text
)
returns void
language plpgsql
security definer
set search_path = ''
as $update$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_branch_id is null then raise exception 'BRANCH_REQUIRED'; end if;
  if length(trim(coalesce(p_address,'')))<5 or length(trim(coalesce(p_city,'')))<2 then
    raise exception 'BRANCH_ADDRESS_AND_CITY_REQUIRED';
  end if;
  if p_latitude is null or p_longitude is null
     or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'BRANCH_COORDINATES_REQUIRED';
  end if;
  if p_location_source not in ('gps','google_maps','manual','test_fixture') then
    raise exception 'BRANCH_LOCATION_SOURCE_REQUIRED';
  end if;
  if p_hours_mode not in ('automatic','always_open','manual') then
    raise exception 'BRANCH_HOURS_MODE_INVALID';
  end if;
  if p_opening_hours is null or jsonb_typeof(p_opening_hours)<>'object' then
    raise exception 'BRANCH_OPENING_HOURS_REQUIRED';
  end if;
  if coalesce(trim(p_timezone),'')='' then raise exception 'BRANCH_TIMEZONE_REQUIRED'; end if;

  update public.store_branches
  set address=trim(p_address),
      city=trim(p_city),
      latitude=p_latitude,
      longitude=p_longitude,
      maps_url=nullif(trim(coalesce(p_maps_url,'')),''),
      location_source=p_location_source,
      hours_mode=p_hours_mode,
      opening_hours=p_opening_hours,
      timezone=trim(p_timezone),
      consent_contact_name=nullif(trim(coalesce(p_consent_contact_name,'')),''),
      consent_contact_role=nullif(trim(coalesce(p_consent_contact_role,'')),''),
      consent_method=nullif(trim(coalesce(p_consent_method,'')),''),
      consent_recorded_at=p_consent_recorded_at,
      consent_evidence_url=nullif(trim(coalesce(p_consent_evidence_url,'')),''),
      consent_status=case
        when p_location_source='test_fixture' then 'test_fixture'
        when p_consent_evidence_url like 'https://%' then 'documented'
        else 'merchant_confirmed'
      end
  where id=p_branch_id;

  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
end;
$update$;

revoke all on function public.admin_update_branch_profile(uuid,text,text,double precision,double precision,text,text,text,jsonb,text,text,text,text,timestamptz,text) from public,anon;
grant execute on function public.admin_update_branch_profile(uuid,text,text,double precision,double precision,text,text,text,jsonb,text,text,text,text,timestamptz,text) to authenticated;

create or replace function public.admin_publish_branch_to_customers(p_branch_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $publish$
declare
  v_branch public.store_branches%rowtype;
  v_store public.stores%rowtype;
  v_has_price boolean;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;

  select * into v_branch from public.store_branches where id=p_branch_id for update;
  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
  select * into v_store from public.stores where id=v_branch.store_id;
  if not found or v_store.status<>'approved' then raise exception 'STORE_NOT_APPROVED'; end if;
  if v_branch.status<>'approved' then raise exception 'BRANCH_NOT_APPROVED'; end if;
  if v_branch.latitude is null or v_branch.longitude is null
     or v_branch.address is null or length(trim(v_branch.address))<5
     or v_branch.city is null or length(trim(v_branch.city))<2
     or v_branch.location_source is null then
    raise exception 'BRANCH_LOCATION_INCOMPLETE';
  end if;
  if v_branch.hours_mode not in ('automatic','always_open','manual')
     or v_branch.opening_hours is null then
    raise exception 'BRANCH_HOURS_INCOMPLETE';
  end if;

  if v_branch.consent_status='test_fixture' then
    if position('TEST' in upper(v_store.name))=0 or position('TEST' in upper(v_branch.name))=0 then
      raise exception 'TEST_FIXTURE_CONSENT_OVERRIDE_NOT_ALLOWED';
    end if;
  elsif v_branch.consent_status<>'documented'
     or v_branch.consent_contact_name is null
     or v_branch.consent_contact_role is null
     or v_branch.consent_method is null
     or v_branch.consent_recorded_at is null
     or v_branch.consent_evidence_url is null
     or v_branch.consent_evidence_url !~ '^https://' then
    raise exception 'BRANCH_CONSENT_EVIDENCE_REQUIRED';
  end if;

  select exists(
    select 1 from public.products p
    join public.price_snapshots ps on ps.product_id=p.id
      and ps.branch_id=v_branch.id
      and ps.verification_status='verified'
      and ps.price_kind='exact'
    where p.store_id=v_branch.store_id
      and p.status='approved'
      and p.is_available=true
  ) into v_has_price;
  if not v_has_price then raise exception 'BRANCH_VERIFIED_PRODUCT_PRICE_REQUIRED'; end if;

  update public.store_branches
  set customer_visible=true,published_at=now()
  where id=p_branch_id;
end;
$publish$;

revoke all on function public.admin_publish_branch_to_customers(uuid) from public,anon;
grant execute on function public.admin_publish_branch_to_customers(uuid) to authenticated;

create or replace function public.get_delivery_quote(
  p_branch_id uuid,
  p_customer_latitude double precision,
  p_customer_longitude double precision
)
returns table(
  branch_id uuid,
  estimated_distance_km numeric,
  customer_delivery_fee_mad numeric,
  courier_fee_mad numeric
)
language plpgsql
security definer
set search_path = ''
as $quote$
declare
  v_branch public.store_branches%rowtype;
  v_distance numeric(8,2);
begin
  if p_customer_latitude is null or p_customer_longitude is null
     or p_customer_latitude not between -90 and 90
     or p_customer_longitude not between -180 and 180 then
    raise exception 'VALID_DELIVERY_LOCATION_REQUIRED';
  end if;

  select b.* into v_branch
  from public.store_branches b
  join public.stores s on s.id = b.store_id
  where b.id = p_branch_id
    and b.status = 'approved'
    and b.customer_visible is true
    and b.is_open = true
    and b.latitude is not null
    and b.longitude is not null
    and public.is_branch_open_now(b.id)
    and s.status = 'approved';

  if not found then raise exception 'BRANCH_NOT_AVAILABLE'; end if;

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);

  return query
  select p_branch_id,
         v_distance,
         private.customer_delivery_fee_for_distance(v_distance),
         null::numeric;
end;
$quote$;

grant execute on function public.get_delivery_quote(uuid,double precision,double precision)
  to anon, authenticated;


create or replace function public.create_order(
  p_branch_id uuid,
  p_delivery_address text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_expected_delivery_fee numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $order$
declare
  v_user uuid := (select auth.uid());
  v_customer_phone text;
  v_branch public.store_branches%rowtype;
  v_store_mode text;
  v_product public.products%rowtype;
  v_price public.price_snapshots%rowtype;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_option_ids uuid[];
  v_option_count integer;
  v_distinct_option_count integer;
  v_valid_option_count integer;
  v_group record;
  v_selected_count integer;
  v_min_select integer;
  v_max_select integer;
  v_reference_price numeric(10,2);
  v_jib_addon numeric(10,2);
  v_customization_total numeric(10,2);
  v_unit_price numeric(10,2);
  v_customization_snapshot jsonb;
  v_subtotal numeric(10,2) := 0;
  v_delivery_fee numeric(10,2);
  v_total numeric(10,2);
  v_distance numeric(8,2);
  v_courier_fee numeric(10,2);
  v_order_id uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;

  select nullif(trim(p.phone),'') into v_customer_phone
  from public.profiles p
  where p.id = v_user;

  if v_customer_phone is null
     or length(v_customer_phone) < 8
     or translate(v_customer_phone,'+0123456789 ()-','') <> '' then
    raise exception 'CUSTOMER_PHONE_REQUIRED';
  end if;

  if length(trim(coalesce(p_delivery_address,''))) < 8 then
    raise exception 'DELIVERY_ADDRESS_REQUIRED';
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

  select b.* into v_branch
  from public.store_branches b
  join public.stores s on s.id = b.store_id
  where b.id = p_branch_id
    and b.status = 'approved'
    and b.customer_visible is true
    and b.is_open = true
    and b.latitude is not null
    and b.longitude is not null
    and public.is_branch_open_now(b.id)
    and s.status = 'approved'
  for share of b;

  if not found then raise exception 'BRANCH_NOT_AVAILABLE'; end if;

  select s.fulfillment_mode into v_store_mode
  from public.stores s
  where s.id = v_branch.store_id
    and s.status = 'approved'
  for share;

  if not found then raise exception 'STORE_NOT_AVAILABLE'; end if;

  select ds.customer_delivery_fee_mad into v_delivery_fee
  from public.delivery_settings ds
  where ds.singleton = true
    and ds.delivery_fee_enabled = true;

  if not found then raise exception 'DELIVERY_PRICING_NOT_CONFIGURED'; end if;

  if p_expected_delivery_fee is null or p_expected_delivery_fee <> v_delivery_fee then
    raise exception 'DELIVERY_FEE_CHANGED';
  end if;

  v_distance := round((
    6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((p_customer_latitude - v_branch.latitude) / 2)),2) +
      cos(radians(v_branch.latitude)) * cos(radians(p_customer_latitude)) *
      power(sin(radians((p_customer_longitude - v_branch.longitude) / 2)),2)
    )))
  )::numeric,2);

  -- No courier rate is selected until JIB approves one of the pending compensation models.
  v_courier_fee := private.courier_fee_for_distance(v_distance);

  insert into public.orders(
    customer_id,customer_phone,store_id,branch_id,status,payment_method,payment_status,
    delivery_address,customer_latitude,customer_longitude,estimated_distance_km,
    subtotal_mad,delivery_fee_mad,total_mad,courier_fee_mad,fulfillment_mode_snapshot
  )
  values (
    v_user,v_customer_phone,v_branch.store_id,v_branch.id,'placed','cash_on_delivery','pending',
    trim(p_delivery_address),p_customer_latitude,p_customer_longitude,v_distance,
    0,v_delivery_fee,0,v_courier_fee,v_store_mode
  )
  returning id into v_order_id;

  for v_item in
    select value from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;

    if v_qty is null or v_qty < 1 or v_qty > 50 then
      raise exception 'INVALID_ITEM_QUANTITY';
    end if;

    select * into v_product
    from public.products p
    where p.id = v_product_id
      and p.store_id = v_branch.store_id
      and p.status = 'approved'
      and p.is_available = true
    for share;

    if not found then raise exception 'PRODUCT_NOT_APPROVED'; end if;

    select ps.* into v_price
    from public.price_snapshots ps
    where ps.product_id = v_product.id
      and ps.branch_id = v_branch.id
      and ps.verification_status = 'verified'
      and ps.price_kind = 'exact'
    order by ps.observed_at desc, ps.created_at desc
    limit 1
    for share;

    if not found then raise exception 'PRICE_NOT_VERIFIED'; end if;

    v_reference_price := v_price.reference_price_mad;
    v_jib_addon := v_price.jib_addon_mad;

    if jsonb_typeof(coalesce(v_item->'option_ids','[]'::jsonb)) <> 'array' then
      raise exception 'INVALID_PRODUCT_OPTIONS';
    end if;

    select coalesce(array_agg(value::uuid),'{}'::uuid[])
      into v_option_ids
    from jsonb_array_elements_text(coalesce(v_item->'option_ids','[]'::jsonb));

    select count(*),count(distinct option_id)
      into v_option_count,v_distinct_option_count
    from unnest(v_option_ids) as selected(option_id);

    if v_option_count <> v_distinct_option_count then
      raise exception 'DUPLICATE_OPTION_SELECTION';
    end if;

    select count(*) into v_valid_option_count
    from unnest(v_option_ids) as selected(option_id)
    join public.product_options o on o.id = selected.option_id and o.is_active = true
    join public.product_option_groups g on g.id = o.group_id
      and g.product_id = v_product.id and g.is_active = true;

    if v_valid_option_count <> cardinality(v_option_ids) then
      raise exception 'INVALID_PRODUCT_OPTION';
    end if;

    for v_group in
      select g.id,g.title,g.is_required,g.min_select,g.max_select,g.selection_type
      from public.product_option_groups g
      where g.product_id = v_product.id and g.is_active = true
      order by g.display_order,g.created_at
    loop
      select count(*) into v_selected_count
      from public.product_options o
      where o.group_id = v_group.id
        and o.id = any(v_option_ids)
        and o.is_active = true;

      v_min_select := greatest(v_group.min_select,case when v_group.is_required then 1 else 0 end);
      v_max_select := case when v_group.selection_type = 'single' then 1 else v_group.max_select end;
      if v_selected_count < v_min_select or v_selected_count > v_max_select then
        raise exception 'INVALID_PRODUCT_OPTION_SELECTION';
      end if;
    end loop;

    select coalesce(sum(o.price_delta_mad),0)
      into v_customization_total
    from public.product_options o
    join public.product_option_groups g on g.id = o.group_id
    where o.id = any(v_option_ids)
      and o.is_active = true
      and g.product_id = v_product.id
      and g.is_active = true;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'group_id',g.id,
          'group_title',g.title,
          'option_id',o.id,
          'option_name',o.name,
          'price_delta_mad',o.price_delta_mad
        ) order by g.display_order,o.display_order
      ),
      '[]'::jsonb
    ) into v_customization_snapshot
    from public.product_options o
    join public.product_option_groups g on g.id = o.group_id
    where o.id = any(v_option_ids)
      and o.is_active = true
      and g.product_id = v_product.id
      and g.is_active = true;

    v_unit_price := v_reference_price + v_jib_addon + v_customization_total;

    insert into public.order_items(
      order_id,product_id,product_name_snapshot,unit_price_mad,
      reference_unit_price_mad,jib_addon_mad,quantity,line_total_mad,
      price_snapshot_id,customization_total_mad,customization_snapshot
    )
    values (
      v_order_id,v_product.id,v_product.name,v_unit_price,
      v_reference_price,v_jib_addon,v_qty,v_unit_price*v_qty,
      v_price.id,v_customization_total,v_customization_snapshot
    );

    v_subtotal := v_subtotal + (v_unit_price * v_qty);
  end loop;

  if v_subtotal < 69 then raise exception 'MINIMUM_ORDER_NOT_MET'; end if;

  v_total := v_subtotal + v_delivery_fee;

  update public.orders
  set subtotal_mad = v_subtotal,
      total_mad = v_total
  where id = v_order_id;

  if v_store_mode = 'courier_purchase' then
    perform private.auto_dispatch_city(v_branch.city);
  end if;

  return v_order_id;
end;
$order$;


