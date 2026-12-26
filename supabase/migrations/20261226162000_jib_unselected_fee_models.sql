-- The owner has not selected a customer delivery fee or courier pay model yet.
-- Keep checkout disabled in jib-test until both decisions are explicitly provided.
update public.delivery_settings
set delivery_fee_enabled=false,
    customer_delivery_fee_mad=0,
    courier_compensation_model='unconfigured',
    courier_compensation_bands='[]'::jsonb,
    updated_at=now()
where singleton=true;
