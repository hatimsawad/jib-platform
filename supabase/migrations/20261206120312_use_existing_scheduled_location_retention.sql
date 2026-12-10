drop trigger if exists courier_location_events_prune_90_days on public.courier_location_events;
drop function if exists private.prune_courier_location_events();