-- Configurable customer delivery fee, courier rate bands, and reassignment deadline.
-- The seed values below are TEST ONLY and apply to jib-test, not production.
alter table public.delivery_settings
  add column if not exists courier_compensation_model text not null default 'unconfigured'
    check (courier_compensation_model in ('unconfigured','A','B')),
  add column if not exists courier_compensation_bands jsonb not null default '[]'::jsonb,
  add column if not exists courier_acceptance_deadline_seconds integer not null default 60
    check (courier_acceptance_deadline_seconds between 15 and 900);

create or replace function private.courier_fee_for_distance(p_distance_km numeric)
returns numeric
language plpgsql
stable
set search_path = ''
as $fee$
declare
  v_model text;
  v_bands jsonb;
  v_fee numeric(10,2);
begin
  if p_distance_km is null or p_distance_km < 0 then
    raise exception 'INVALID_DISTANCE';
  end if;

  select ds.courier_compensation_model,ds.courier_compensation_bands
    into v_model,v_bands
  from public.delivery_settings ds
  where ds.singleton = true;

  if not found or v_model = 'unconfigured' then
    raise exception 'COURIER_COMPENSATION_NOT_CONFIGURED';
  end if;

  select (band->>'fee_mad')::numeric
    into v_fee
  from jsonb_array_elements(v_bands) as bands(band)
  where
    case
      when nullif(band->>'max_km','') is null then true
      else p_distance_km <= (band->>'max_km')::numeric
    end
  order by
    case when nullif(band->>'max_km','') is null then 1 else 0 end,
    nullif(band->>'max_km','')::numeric
  limit 1;

  if v_fee is null or v_fee < 0 then
    raise exception 'COURIER_COMPENSATION_BANDS_INVALID';
  end if;

  return v_fee;
end;
$fee$;

revoke all on function private.courier_fee_for_distance(numeric) from public, anon, authenticated;

-- A transparent TEST-only configuration permits the internal order-flow exercise.
-- Delivery for this test branch is free; no live customer fee is being chosen.
update public.delivery_settings
set delivery_fee_enabled = true,
    customer_delivery_fee_mad = 0,
    courier_compensation_model = 'B',
    courier_compensation_bands = '[
      {"max_km":6,"fee_mad":10},
      {"max_km":11,"fee_mad":20},
      {"max_km":15,"fee_mad":25},
      {"max_km":null,"fee_mad":30}
    ]'::jsonb,
    courier_acceptance_deadline_seconds = 60,
    updated_at = now()
where singleton = true;

