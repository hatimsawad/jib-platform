
-- Use the exact Google Maps destination published by the Marjane El Menzeh merchant-directory listing.
update public.catalog_import_branches
set latitude=33.857178135443,
    longitude=-6.8574108213401,
    maps_url='https://www.google.com/maps/dir/?api=1&destination=33.857178135443%2C-6.8574108213401',
    maps_url_type='place_pin',
    location_status='verified_coordinates',
    source_url='https://geebservices.com/pdv/marjane-market-el-menzeh-majorelle/',
    source_type='third_party_directory',
    notes=concat_ws(E'\n',nullif(notes,''),'Coordinates are the exact Google Maps destination linked from the Marjane Market El Menzeh Majorelle directory listing. The earlier OSM point was cross-checked against this Google Maps route destination. Order readiness and merchant consent remain unchanged.')
where id='fa596b6f-7857-40aa-9e1c-58e94ca78eb0';

-- PAUL's official Rabat branch locator confirms the El Menzeh / Quiada branch.
-- Mapcarta / OpenStreetMap independently identifies PAUL at this point beside Marjane El Menzeh.
update public.catalog_import_branches
set latitude=33.85665,
    longitude=-6.85743,
    maps_url='https://www.google.com/maps/search/?api=1&query=33.85665%2C-6.85743',
    maps_url_type='place_pin',
    location_status='verified_coordinates',
    source_url='https://mapcarta.com/fr/W1497614258',
    source_type='third_party_directory',
    notes=concat_ws(E'\n',nullif(notes,''),'Coordinates from Mapcarta/OpenStreetMap PAUL POI W1497614258; branch identity corroborated by official PAUL Morocco store locator listing PAUL Al Menzeh at Quiada, Ctre Commune El Menzeh. Merchant consent and order-readiness remain unchanged.')
where id='09199035-69fb-4adc-8904-ecfa228037a5';
