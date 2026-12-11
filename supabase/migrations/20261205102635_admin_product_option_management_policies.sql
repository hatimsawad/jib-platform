grant select,insert,update,delete on public.product_option_groups,public.product_options to authenticated;
drop policy if exists "Admins manage product option groups" on public.product_option_groups;
create policy "Admins manage product option groups"
on public.product_option_groups for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));
drop policy if exists "Admins manage product options" on public.product_options;
create policy "Admins manage product options"
on public.product_options for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));