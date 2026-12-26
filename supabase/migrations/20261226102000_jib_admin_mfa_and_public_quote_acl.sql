-- Require MFA assurance level 2 for every JIB administrator authorization.
-- This uses the protected admin_users table and the signed JWT assurance claim,
-- never user-editable user_metadata.
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and (select auth.jwt()->>'aal') = 'aal2'
    and exists (
      select 1
      from public.admin_users a
      where a.user_id = (select auth.uid())
    );
$function$;

revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- Delivery quote contains no public catalogue data needed before sign-in.
-- Keep nearby-branch discovery and the approved catalogue readers public,
-- but require a signed-in user for the per-order delivery quote.
revoke all on function public.get_delivery_quote(uuid,double precision,double precision)
  from public, anon;
grant execute on function public.get_delivery_quote(uuid,double precision,double precision)
  to authenticated;
