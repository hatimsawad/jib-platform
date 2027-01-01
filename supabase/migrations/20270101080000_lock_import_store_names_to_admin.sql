-- Imported branch/store source names are manager-only.
-- Customer catalog delivery is provided through the security-definer customer RPC.

drop policy if exists catalog_import_stores_authenticated_read on public.catalog_import_stores;

create policy catalog_import_stores_admin_select
on public.catalog_import_stores
for select
to authenticated
using ((select private.is_admin()));
