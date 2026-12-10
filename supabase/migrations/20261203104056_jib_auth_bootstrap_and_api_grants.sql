
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.phone, ''),
    'customer'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;
grant select on public.profiles, public.stores, public.store_branches, public.products,
  public.courier_profiles, public.orders, public.order_items,
  public.courier_location_events, public.courier_wallet_ledger to authenticated;
grant select on public.stores, public.store_branches, public.products to anon;
grant insert on public.orders, public.order_items, public.courier_location_events to authenticated;
