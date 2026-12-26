-- Register the previously applied TEST-only opening-hours override as source-controlled SQL.
-- This is deliberately scoped to the uniquely named TEST fixture and its exact test IDs.
do $$
declare
  v_before jsonb;
  v_after jsonb;
begin
  select jsonb_build_object(
    'hours_mode',hours_mode,'is_open',is_open,'opening_hours',opening_hours,
    'availability_override',availability_override,'location_source',location_source,
    'consent_status',consent_status,'customer_visible',customer_visible
  ) into v_before
  from public.store_branches
  where id='020f5729-5ec9-44f2-8e97-98a2b92e0610'
    and store_id='d839740e-5f60-4b9c-8b00-b067d6464ba1'
    and name='McDonald''s El Menzeh · TEST'
  for update;

  if v_before is null then raise exception 'TEST_BRANCH_FIXTURE_NOT_FOUND'; end if;

  update public.store_branches
  set hours_mode='always_open',
      is_open=true,
      timezone='Africa/Casablanca',
      opening_hours=jsonb_build_object(
        'mon',jsonb_build_object('open','00:00','close','23:59','closed',false),
        'tue',jsonb_build_object('open','00:00','close','23:59','closed',false),
        'wed',jsonb_build_object('open','00:00','close','23:59','closed',false),
        'thu',jsonb_build_object('open','00:00','close','23:59','closed',false),
        'fri',jsonb_build_object('open','00:00','close','23:59','closed',false),
        'sat',jsonb_build_object('open','00:00','close','23:59','closed',false),
        'sun',jsonb_build_object('open','00:00','close','23:59','closed',false)
      ),
      availability_override='open',
      location_source='test_fixture',
      consent_status='test_fixture',
      customer_visible=true,
      published_at=coalesce(published_at,now())
  where id='020f5729-5ec9-44f2-8e97-98a2b92e0610'
    and store_id='d839740e-5f60-4b9c-8b00-b067d6464ba1'
    and name='McDonald''s El Menzeh · TEST';

  select jsonb_build_object(
    'hours_mode',hours_mode,'is_open',is_open,'opening_hours',opening_hours,
    'availability_override',availability_override,'location_source',location_source,
    'consent_status',consent_status,'customer_visible',customer_visible
  ) into v_after
  from public.store_branches
  where id='020f5729-5ec9-44f2-8e97-98a2b92e0610';

  insert into private.jib_admin_audit_events(
    actor_id,entity_type,entity_id,action,before_state,after_state
  )
  select null,'store_branch_test_fixture',
    '020f5729-5ec9-44f2-8e97-98a2b92e0610',
    'register_test_hours_override',
    v_before,v_after
  where not exists(
    select 1 from private.jib_admin_audit_events
    where entity_type='store_branch_test_fixture'
      and entity_id='020f5729-5ec9-44f2-8e97-98a2b92e0610'
      and action='register_test_hours_override'
  );
end;
$$;
