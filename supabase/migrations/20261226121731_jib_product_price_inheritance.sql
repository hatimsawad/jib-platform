-- Brand/product-level price templates with per-branch overrides.
-- Effective prices continue to be materialized in price_snapshots, the server checkout source of truth.

create table if not exists public.product_price_templates(
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null unique references public.products(id) on delete cascade,
  reference_price_mad numeric(10,2) not null check(reference_price_mad>0),
  jib_addon_mad numeric(10,2) not null default 0 check(jib_addon_mad in (0,1,2,5)),
  verification_status text not null default 'unverified'
    check(verification_status in ('unverified','cross_checked','verified','stale','rejected')),
  source text not null check(length(trim(source)) between 2 and 500),
  source_url text,
  verification_note text,
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.branch_price_overrides(
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  branch_id uuid not null references public.store_branches(id) on delete cascade,
  reference_price_mad numeric(10,2) not null check(reference_price_mad>0),
  jib_addon_mad numeric(10,2) not null default 0 check(jib_addon_mad in (0,1,2,5)),
  verification_status text not null default 'unverified'
    check(verification_status in ('unverified','cross_checked','verified','stale','rejected')),
  source text not null check(length(trim(source)) between 2 and 500),
  source_url text,
  verification_note text,
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint branch_price_overrides_product_branch_key unique(product_id,branch_id)
);

create index if not exists product_price_templates_status_idx
  on public.product_price_templates(verification_status,updated_at desc);
create index if not exists branch_price_overrides_branch_idx
  on public.branch_price_overrides(branch_id,product_id);

alter table public.product_price_templates enable row level security;
alter table public.branch_price_overrides enable row level security;

drop policy if exists product_price_templates_admin_manage on public.product_price_templates;
create policy product_price_templates_admin_manage
on public.product_price_templates for all to authenticated
using((select private.is_admin()))
with check((select private.is_admin()));

drop policy if exists branch_price_overrides_admin_manage on public.branch_price_overrides;
create policy branch_price_overrides_admin_manage
on public.branch_price_overrides for all to authenticated
using((select private.is_admin()))
with check((select private.is_admin()));

revoke all on public.product_price_templates from public,anon,authenticated;
revoke all on public.branch_price_overrides from public,anon,authenticated;
grant select,insert,update,delete on public.product_price_templates to authenticated;
grant select,insert,update,delete on public.branch_price_overrides to authenticated;

create or replace function public.admin_upsert_product_price_template(
  p_product_id uuid,
  p_reference_price_mad numeric,
  p_jib_addon_mad numeric,
  p_verification_status text,
  p_source text,
  p_source_url text,
  p_verification_note text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $template$
declare
  v_store_id uuid;
  v_count integer:=0;
  v_snapshot_status text;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_reference_price_mad is null or p_reference_price_mad<=0 then raise exception 'INVALID_REFERENCE_PRICE'; end if;
  if p_jib_addon_mad not in (0,1,2,5) then raise exception 'INVALID_JIB_ADDON'; end if;
  if p_verification_status not in ('unverified','cross_checked','verified','stale','rejected') then raise exception 'INVALID_PRICE_STATUS'; end if;
  if length(trim(coalesce(p_source,'')))<2 then raise exception 'PRICE_SOURCE_REQUIRED'; end if;
  if p_verification_status='verified' and (
    p_source_url is null or p_source_url !~ '^https://'
    or length(trim(coalesce(p_verification_note,'')))<8
  ) then raise exception 'VERIFIED_PRICE_EVIDENCE_REQUIRED'; end if;

  select store_id into v_store_id from public.products where id=p_product_id;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;

  insert into public.product_price_templates(
    product_id,reference_price_mad,jib_addon_mad,verification_status,source,source_url,
    verification_note,verified_at,verified_by,updated_at
  )
  values(
    p_product_id,p_reference_price_mad,p_jib_addon_mad,p_verification_status,
    trim(p_source),nullif(trim(coalesce(p_source_url,'')),''),
    nullif(trim(coalesce(p_verification_note,'')),''),
    case when p_verification_status='verified' then now() else null end,
    case when p_verification_status='verified' then (select auth.uid()) else null end,
    now()
  )
  on conflict(product_id) do update set
    reference_price_mad=excluded.reference_price_mad,
    jib_addon_mad=excluded.jib_addon_mad,
    verification_status=excluded.verification_status,
    source=excluded.source,
    source_url=excluded.source_url,
    verification_note=excluded.verification_note,
    verified_at=excluded.verified_at,
    verified_by=excluded.verified_by,
    updated_at=now();

  v_snapshot_status:=p_verification_status;
  insert into public.price_snapshots(
    product_id,branch_id,region,reference_price_mad,jib_addon_mad,price_kind,
    source,observed_at,verification_status,verification_note,created_by
  )
  select
    p_product_id,b.id,b.city,p_reference_price_mad,p_jib_addon_mad,'exact',
    left(trim(p_source)||case when p_source_url is not null then ' · '||p_source_url else '' end,500),
    now(),v_snapshot_status,p_verification_note,(select auth.uid())
  from public.store_branches b
  where b.store_id=v_store_id
    and not exists(
      select 1 from public.branch_price_overrides o
      where o.product_id=p_product_id and o.branch_id=b.id
    );
  get diagnostics v_count = row_count;

  return v_count;
end;
$template$;

revoke all on function public.admin_upsert_product_price_template(uuid,numeric,numeric,text,text,text,text) from public,anon;
grant execute on function public.admin_upsert_product_price_template(uuid,numeric,numeric,text,text,text,text) to authenticated;

create or replace function public.admin_upsert_branch_price_override(
  p_product_id uuid,
  p_branch_id uuid,
  p_reference_price_mad numeric,
  p_jib_addon_mad numeric,
  p_verification_status text,
  p_source text,
  p_source_url text,
  p_verification_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $override$
declare
  v_store_id uuid;
  v_branch_store_id uuid;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_reference_price_mad is null or p_reference_price_mad<=0 then raise exception 'INVALID_REFERENCE_PRICE'; end if;
  if p_jib_addon_mad not in (0,1,2,5) then raise exception 'INVALID_JIB_ADDON'; end if;
  if p_verification_status not in ('unverified','cross_checked','verified','stale','rejected') then raise exception 'INVALID_PRICE_STATUS'; end if;
  if length(trim(coalesce(p_source,'')))<2 then raise exception 'PRICE_SOURCE_REQUIRED'; end if;
  if p_verification_status='verified' and (
    p_source_url is null or p_source_url !~ '^https://'
    or length(trim(coalesce(p_verification_note,'')))<8
  ) then raise exception 'VERIFIED_PRICE_EVIDENCE_REQUIRED'; end if;

  select store_id into v_store_id from public.products where id=p_product_id;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;

  select store_id into v_branch_store_id from public.store_branches where id=p_branch_id;
  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;
  if v_branch_store_id<>v_store_id then raise exception 'BRANCH_PRODUCT_STORE_MISMATCH'; end if;

  insert into public.branch_price_overrides(
    product_id,branch_id,reference_price_mad,jib_addon_mad,verification_status,source,
    source_url,verification_note,verified_at,verified_by,updated_at
  )
  values(
    p_product_id,p_branch_id,p_reference_price_mad,p_jib_addon_mad,p_verification_status,
    trim(p_source),nullif(trim(coalesce(p_source_url,'')),''),
    nullif(trim(coalesce(p_verification_note,'')),''),
    case when p_verification_status='verified' then now() else null end,
    case when p_verification_status='verified' then (select auth.uid()) else null end,
    now()
  )
  on conflict(product_id,branch_id) do update set
    reference_price_mad=excluded.reference_price_mad,
    jib_addon_mad=excluded.jib_addon_mad,
    verification_status=excluded.verification_status,
    source=excluded.source,
    source_url=excluded.source_url,
    verification_note=excluded.verification_note,
    verified_at=excluded.verified_at,
    verified_by=excluded.verified_by,
    updated_at=now();

  insert into public.price_snapshots(
    product_id,branch_id,region,reference_price_mad,jib_addon_mad,price_kind,
    source,observed_at,verification_status,verification_note,created_by
  )
  select p_product_id,b.id,b.city,p_reference_price_mad,p_jib_addon_mad,'exact',
         left(trim(p_source)||case when p_source_url is not null then ' · '||p_source_url else '' end,500),
         now(),p_verification_status,p_verification_note,(select auth.uid())
  from public.store_branches b where b.id=p_branch_id;
end;
$override$;

revoke all on function public.admin_upsert_branch_price_override(uuid,uuid,numeric,numeric,text,text,text,text) from public,anon;
grant execute on function public.admin_upsert_branch_price_override(uuid,uuid,numeric,numeric,text,text,text,text) to authenticated;

create or replace function public.admin_clear_branch_price_override(p_product_id uuid,p_branch_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $clear$
declare
  v_template public.product_price_templates%rowtype;
  v_branch public.store_branches%rowtype;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  delete from public.branch_price_overrides
  where product_id=p_product_id and branch_id=p_branch_id;

  select * into v_branch from public.store_branches where id=p_branch_id;
  if not found then raise exception 'BRANCH_NOT_FOUND'; end if;

  select * into v_template from public.product_price_templates where product_id=p_product_id;
  if not found then
    update public.price_snapshots
    set verification_status='stale',verification_note='Branch override cleared; no inherited template exists.'
    where product_id=p_product_id and branch_id=p_branch_id
      and verification_status='verified';
    return;
  end if;

  insert into public.price_snapshots(
    product_id,branch_id,region,reference_price_mad,jib_addon_mad,price_kind,
    source,observed_at,verification_status,verification_note,created_by
  )
  values(
    p_product_id,p_branch_id,v_branch.city,v_template.reference_price_mad,v_template.jib_addon_mad,'exact',
    left('Inherited template: '||v_template.source||coalesce(' · '||v_template.source_url,''),500),
    now(),v_template.verification_status,v_template.verification_note,(select auth.uid())
  );
end;
$clear$;

revoke all on function public.admin_clear_branch_price_override(uuid,uuid) from public,anon;
grant execute on function public.admin_clear_branch_price_override(uuid,uuid) to authenticated;

create or replace function public.admin_list_product_price_templates(p_limit integer default 500)
returns table(
 product_id uuid,
 store_name text,
 product_name text,
 reference_price_mad numeric,
 jib_addon_mad numeric,
 verification_status text,
 source text,
 source_url text,
 verification_note text,
 branch_override_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $list$
begin
 if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
 return query
 select t.product_id,s.name,p.name,t.reference_price_mad,t.jib_addon_mad,t.verification_status,
        t.source,t.source_url,t.verification_note,
        (select count(*)::integer from public.branch_price_overrides o where o.product_id=t.product_id)
 from public.product_price_templates t
 join public.products p on p.id=t.product_id
 join public.stores s on s.id=p.store_id
 order by s.name,p.name
 limit greatest(1,least(coalesce(p_limit,500),1000));
end;
$list$;

revoke all on function public.admin_list_product_price_templates(integer) from public,anon;
grant execute on function public.admin_list_product_price_templates(integer) to authenticated;

-- Newly created branches inherit each product template unless a branch override exists.
create or replace function private.sync_branch_product_price_templates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $sync$
begin
  insert into public.price_snapshots(
    product_id,branch_id,region,reference_price_mad,jib_addon_mad,price_kind,
    source,observed_at,verification_status,verification_note,created_by
  )
  select t.product_id,new.id,new.city,t.reference_price_mad,t.jib_addon_mad,'exact',
         left('Inherited template: '||t.source||coalesce(' · '||t.source_url,''),500),
         now(),t.verification_status,t.verification_note,t.verified_by
  from public.product_price_templates t
  join public.products p on p.id=t.product_id and p.store_id=new.store_id
  where not exists(
    select 1 from public.branch_price_overrides o
    where o.product_id=t.product_id and o.branch_id=new.id
  );
  return new;
end;
$sync$;

revoke all on function private.sync_branch_product_price_templates() from public,anon,authenticated;
drop trigger if exists sync_branch_product_price_templates_after_branch_insert on public.store_branches;
create trigger sync_branch_product_price_templates_after_branch_insert
after insert on public.store_branches
for each row execute function private.sync_branch_product_price_templates();
