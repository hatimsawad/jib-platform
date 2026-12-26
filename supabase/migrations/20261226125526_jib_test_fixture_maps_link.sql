-- Verified TEST-only map link for the McDonald's El Menzeh fixture.
update public.store_branches b
set maps_url='https://www.google.com/maps/search/?api=1&query=V4FX%2B39G%20Mosque%20Rachd%2C%20Ouled%20Mbarek%20El%20Menzeh%2C%20Morocco'
from public.stores s
where s.id=b.store_id
  and s.name='McDonald''s · TEST'
  and b.name='McDonald''s El Menzeh · TEST'
  and b.location_source='test_fixture'
  and b.latitude=33.87275
  and b.longitude=-6.85149;
