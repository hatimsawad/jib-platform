alter table public.delivery_settings
  drop constraint if exists delivery_settings_courier_acceptance_deadline_seconds_check;
alter table public.delivery_settings
  add constraint delivery_settings_courier_acceptance_deadline_seconds_check
  check(courier_acceptance_deadline_seconds between 60 and 900);
