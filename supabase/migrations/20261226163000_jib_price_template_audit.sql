-- Audit every price template, branch override, and materialized price snapshot change.
create or replace function private.audit_jib_price_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $audit$
declare
  v_actor uuid := (select auth.uid());
  v_entity_id text;
  v_before jsonb;
  v_after jsonb;
begin
  if v_actor is not null and not private.is_admin() then
    raise exception 'ADMIN_REQUIRED';
  end if;
  if tg_op='INSERT' then
    v_entity_id := coalesce(to_jsonb(new)->>'id',to_jsonb(new)->>'product_id');
    v_before := null;
    v_after := to_jsonb(new);
  elsif tg_op='UPDATE' then
    v_entity_id := coalesce(to_jsonb(new)->>'id',to_jsonb(new)->>'product_id');
    v_before := to_jsonb(old);
    v_after := to_jsonb(new);
  else
    v_entity_id := coalesce(to_jsonb(old)->>'id',to_jsonb(old)->>'product_id');
    v_before := to_jsonb(old);
    v_after := null;
  end if;
  insert into private.jib_admin_audit_events(actor_id,entity_type,entity_id,action,before_state,after_state)
  values(v_actor,tg_table_name,v_entity_id,lower(tg_op),v_before,v_after);
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$audit$;

revoke all on function private.audit_jib_price_change() from public,anon,authenticated;

drop trigger if exists audit_product_price_templates on public.product_price_templates;
create trigger audit_product_price_templates
after insert or update or delete on public.product_price_templates
for each row execute function private.audit_jib_price_change();

drop trigger if exists audit_branch_price_overrides on public.branch_price_overrides;
create trigger audit_branch_price_overrides
after insert or update or delete on public.branch_price_overrides
for each row execute function private.audit_jib_price_change();

drop trigger if exists audit_price_snapshots on public.price_snapshots;
create trigger audit_price_snapshots
after insert or update or delete on public.price_snapshots
for each row execute function private.audit_jib_price_change();
