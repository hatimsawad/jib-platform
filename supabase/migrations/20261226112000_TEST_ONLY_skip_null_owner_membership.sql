-- TEST ONLY: skip owner membership creation for the one guarded ownerless TEST fixture.
-- All ordinary stores still have owner_id NOT NULL through the check constraint.
create or replace function private.add_store_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.owner_id is not null then
    insert into public.store_members(store_id,user_id,member_role)
    values (new.id,new.owner_id,'owner')
    on conflict do nothing;
  end if;
  return new;
end;
$function$;
