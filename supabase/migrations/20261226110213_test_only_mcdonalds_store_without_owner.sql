-- TEST ONLY: allow one isolated system-owned McDonald's El Menzeh fixture on jib-test.
-- Never apply this migration to production or merge it into a production release.
alter table public.stores alter column owner_id drop not null;

alter table public.stores
  add constraint stores_owner_required_unless_named_test_fixture
  check (
    owner_id is not null
    or (
      name = 'McDonald''s · TEST'
      and coalesce(description,'') like '%TEST ONLY%'
    )
  );

create unique index if not exists stores_single_ownerless_test_fixture_idx
  on public.stores(name)
  where owner_id is null;
