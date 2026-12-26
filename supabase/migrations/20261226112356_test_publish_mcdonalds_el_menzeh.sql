-- TEST ONLY: expose the isolated El Menzeh test fixture in the test Preview.
update public.store_branches
set location_source='test_fixture',
    consent_status='test_fixture',
    customer_visible=true,
    published_at=coalesce(published_at,now())
where id='020f5729-5ec9-44f2-8e97-98a2b92e0610'
  and name='McDonald''s El Menzeh · TEST'
  and store_id='d839740e-5f60-4b9c-8b00-b067d6464ba1';

do $$
begin
  if not exists(
    select 1 from public.store_branches
    where id='020f5729-5ec9-44f2-8e97-98a2b92e0610'
      and customer_visible is true
      and consent_status='test_fixture'
  ) then
    raise exception 'TEST_BRANCH_PUBLICATION_FAILED';
  end if;
end;
$$;
