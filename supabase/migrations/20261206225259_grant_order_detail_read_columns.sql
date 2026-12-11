grant select (customization_snapshot, customization_total_mad)
  on table public.order_items to authenticated;

grant select (courier_route_sequence)
  on table public.orders to authenticated;

grant select (current_latitude, current_longitude)
  on table public.courier_profiles to authenticated;
