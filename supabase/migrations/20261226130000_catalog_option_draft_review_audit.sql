-- Audited manager review workflow for staged option drafts.
create or replace function private.log_catalog_option_draft_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $audit$
declare
  v_before jsonb;
  v_after jsonb;
  v_id text;
begin
  if tg_op in ('UPDATE','DELETE') then v_before:=to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then v_after:=to_jsonb(new); end if;
  v_id:=coalesce(new.id,old.id)::text;

  insert into private.jib_admin_audit_events(
    actor_id,entity_type,entity_id,action,before_state,after_state
  )
  values(
    (select auth.uid()),
    'catalog_import_option_draft',
    v_id,
    lower(tg_op),
    v_before,
    v_after
  );

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$audit$;

revoke all on function private.log_catalog_option_draft_change() from public,anon,authenticated;

drop trigger if exists catalog_import_option_drafts_audit on public.catalog_import_option_drafts;
create trigger catalog_import_option_drafts_audit
after insert or update or delete on public.catalog_import_option_drafts
for each row execute function private.log_catalog_option_draft_change();

create or replace function public.admin_list_catalog_option_drafts(p_limit integer default 500)
returns table(
  id uuid,
  import_product_id uuid,
  store_name text,
  product_name text,
  group_key text,
  group_title text,
  option_name text,
  selection_type text,
  is_required boolean,
  min_select integer,
  max_select integer,
  price_delta_mad numeric,
  review_status text,
  source_url text,
  source_note text,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $list$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  return query
  select d.id,d.import_product_id,s.store_name,p.product_name,d.group_key,d.group_title,
         d.option_name,d.selection_type,d.is_required,d.min_select,d.max_select,
         d.price_delta_mad,d.review_status,d.source_url,d.source_note,d.updated_at
  from public.catalog_import_option_drafts d
  join public.catalog_import_products p on p.id=d.import_product_id
  join public.catalog_import_stores s on s.id=p.import_store_id
  order by
    case d.review_status when 'needs_price' then 0 when 'needs_confirmation' then 1 when 'draft' then 2 else 3 end,
    s.store_name,p.product_name,d.group_title,d.display_order
  limit greatest(1,least(coalesce(p_limit,500),1000));
end;
$list$;

revoke all on function public.admin_list_catalog_option_drafts(integer) from public,anon;
grant execute on function public.admin_list_catalog_option_drafts(integer) to authenticated;

create or replace function public.admin_review_catalog_option_drafts(
  p_draft_ids uuid[],
  p_review_status text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $review$
declare
  v_count integer;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_draft_ids is null or cardinality(p_draft_ids)=0 then
    raise exception 'OPTION_DRAFT_IDS_REQUIRED';
  end if;
  if p_review_status not in ('draft','needs_confirmation','needs_price','approved','rejected') then
    raise exception 'INVALID_OPTION_DRAFT_STATUS';
  end if;
  if p_review_status='approved' and exists(
    select 1 from public.catalog_import_option_drafts d
    where d.id=any(p_draft_ids) and d.price_delta_mad is null
  ) then
    raise exception 'OPTION_DRAFT_PRICE_REQUIRED';
  end if;

  update public.catalog_import_option_drafts
  set review_status=p_review_status,updated_at=now()
  where id=any(p_draft_ids)
    and review_status is distinct from p_review_status;

  get diagnostics v_count=row_count;
  return v_count;
end;
$review$;

revoke all on function public.admin_review_catalog_option_drafts(uuid[],text) from public,anon;
grant execute on function public.admin_review_catalog_option_drafts(uuid[],text) to authenticated;
