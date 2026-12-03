-- JIB V2 scheduled maintenance.
-- Apply only AFTER 20261203000000_jib_v2_initial_schema.sql.
-- Enable pg_cron in Supabase Dashboard > Database > Extensions if it is not enabled.
create extension if not exists pg_cron with schema pg_catalog;

-- Expire courier availability shortly after heartbeats stop.
select cron.schedule(
  'jib-v2-expire-stale-couriers',
  '* * * * *',
  $$select private.expire_stale_couriers();$$
);

-- Purge GPS history older than 90 days, daily at 03:00 UTC.
select cron.schedule(
  'jib-v2-purge-courier-location-90d',
  '0 3 * * *',
  $$select private.purge_old_location_events();$$
);
