-- Keep one PAUL record for the Route des Zaërs / Label'Gallery location.
UPDATE public.catalog_import_stores
SET store_name='PAUL - Route des Zaërs',
    area='Km 3.5, Route des Zaërs, Label''Gallery, Rabat',
    source_url='https://maps.firecrawl.dev/place/0xda76b0937cae679%3A0xbcf0bfa908e502d6',
    evidence=concat_ws(E'\n',evidence,'Google Maps confirms PAUL at Label''Gallery, Km 3.5 Route des Zaers. Coordinates 33.9742922,-6.8291375. Public directory entry; operational pickup still requires separate confirmation.'),
    coverage_status='verified_listing'
WHERE external_key='branch:paul-souissi'
  AND store_name='PAUL - Souissi';

DELETE FROM public.catalog_import_stores
WHERE external_key='branch:paul-route-zaers'
  AND batch_id IN (
    SELECT id FROM public.catalog_import_batches
    WHERE source_app='google_maps'
      AND city_scope='Rabat - Route des Zaërs and El Menzeh'
  );

-- The detailed official Yoka menu is the current source for this listed price.
UPDATE public.catalog_import_products
SET observed_price_mad=55
WHERE external_key='yoka:rouleaux-printemps-exotique'
  AND import_store_id IN (
    SELECT id FROM public.catalog_import_stores
    WHERE external_key='yoka-sushi' AND store_name='YOKA Sushi'
  );
