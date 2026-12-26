-- One-time, MFA-gated bootstrap for the first JIB test administrator.
create table if not exists private.admin_bootstrap_tokens(
  token_hash bytea primary key check(octet_length(token_hash)=32),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table private.admin_bootstrap_tokens enable row level security;
revoke all on private.admin_bootstrap_tokens from public,anon,authenticated;

insert into private.admin_bootstrap_tokens(token_hash,expires_at)
values(decode('099e80e248d5ec477c1d4b7726a567a868644dcf5cccc1041ff63b46245b43bc','hex'),now()+interval '7 days');

create or replace function public.claim_admin_bootstrap(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $bootstrap$
declare
  v_consumed bytea;
begin
  if (select auth.uid()) is null or (select auth.jwt()->>'aal')<>'aal2' then
    raise exception 'MFA_AAL2_REQUIRED';
  end if;
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then
    raise exception 'INVALID_ADMIN_BOOTSTRAP_TOKEN';
  end if;
  perform pg_advisory_xact_lock(7412391,99);
  if exists(select 1 from public.admin_users) then
    raise exception 'ADMIN_ALREADY_BOOTSTRAPPED';
  end if;
  update private.admin_bootstrap_tokens
  set consumed_at=now()
  where token_hash=pg_catalog.sha256(convert_to(p_token,'UTF8'))
    and consumed_at is null
    and expires_at>now()
  returning token_hash into v_consumed;
  if v_consumed is null then raise exception 'INVALID_OR_EXPIRED_ADMIN_BOOTSTRAP_TOKEN'; end if;
  insert into public.admin_users(user_id) values((select auth.uid()));
end;
$bootstrap$;

revoke all on function public.claim_admin_bootstrap(text) from public,anon;
grant execute on function public.claim_admin_bootstrap(text) to authenticated;
