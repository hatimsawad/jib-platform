-- Keep option catalog admin-only for writes and expose only active approved options.
drop policy if exists "Public can view active options for approved products" on public.product_option_groups;
drop policy if exists "Admins manage product option groups" on public.product_option_groups;
create policy "Read active product option groups or admin catalog" on public.product_option_groups
 for select to anon,authenticated using((select private.is_admin()) or
 (is_active=true and exists(select 1 from public.products p where p.id=product_id and p.status='approved' and p.is_available=true)));
create policy "Admins insert product option groups" on public.product_option_groups for insert to authenticated with check((select private.is_admin()));
create policy "Admins update product option groups" on public.product_option_groups for update to authenticated using((select private.is_admin())) with check((select private.is_admin()));
create policy "Admins delete product option groups" on public.product_option_groups for delete to authenticated using((select private.is_admin()));

drop policy if exists "Public can view options for active groups" on public.product_options;
drop policy if exists "Admins manage product options" on public.product_options;
create policy "Read active product options or admin catalog" on public.product_options
 for select to anon,authenticated using((select private.is_admin()) or
 (is_active=true and exists(select 1 from public.product_option_groups g join public.products p on p.id=g.product_id where g.id=group_id and g.is_active=true and p.status='approved' and p.is_available=true)));
create policy "Admins insert product options" on public.product_options for insert to authenticated with check((select private.is_admin()));
create policy "Admins update product options" on public.product_options for update to authenticated using((select private.is_admin())) with check((select private.is_admin()));
create policy "Admins delete product options" on public.product_options for delete to authenticated using((select private.is_admin()));

create policy "No direct API access to order live locations" on public.order_live_locations for all to anon,authenticated using(false) with check(false);
create index if not exists order_live_locations_courier_idx on public.order_live_locations(courier_id);
