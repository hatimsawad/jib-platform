-- Add Maps-confirmed Marjane Market and bakery locations in the Route des Zaers / Hay Riad corridor.
DO $$
DECLARE v_batch uuid; v_lemacaron uuid;
BEGIN
  INSERT INTO public.catalog_import_batches(source_app,city_scope,source_url,completeness,notes)
  VALUES('google_maps','Rabat - Route des Zaërs and El Menzeh','https://maps.firecrawl.dev/search?q=Rabat+Route+des+Zaers+El+Menzeh','store_list',
    'Additional Maps-confirmed branches around Marjane Hay Riad, Avenue Mehdi Ben Barka and Avenue Riad; directory-only pending partner verification.')
  ON CONFLICT(source_app,city_scope,source_url) DO UPDATE SET notes=EXCLUDED.notes
  RETURNING id INTO v_batch;

  INSERT INTO public.catalog_import_stores
    (batch_id,external_key,store_name,category,city,area,source_url,evidence,coverage_status,partnership_status,approval_status)
  VALUES
    (v_batch,'maps-brand:lemacaron-maitre-artisan','LeMacaron Maitre Artisan','bakery','Rabat','Marjane Hay Riad, Rabat','https://lemacaron-maroc.com/','Official brand site lists a Marjane Hay Riad point of sale and public product catalog. Google Maps pin at 33.9542376,-6.8528455. Public directory only; JIB partnership unverified.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'branch:marjane-market-rabat-champion','Marjane Market - Rabat Champion','grocery','Rabat','Angle Avenue Mehdi Ben Barka, Rabat 10190','https://maps.firecrawl.dev/place/0xda76cb49047c32d%3A0xc9393b8321c583a2','Google Maps operational listing at Angle Avenue Mehdi Ben Barka. Coordinates 33.9647052,-6.8518789. Public directory only; partnership and pickup unverified.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:marjane-market-hay-riad','Marjane Market - Hay Riad','grocery','Rabat','Avenue Abderrahim Bouabid, Rabat 10100','https://maps.firecrawl.dev/place/0xda712d657f1bf8b%3A0xa13fdc1408264dad','Google Maps operational listing at Avenue Abderrahim Bouabid. Coordinates 33.9533565,-6.8803769. Public directory only; partnership and pickup unverified.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:lemacaron-marjane-hay-riad','LeMacaron Maitre Artisan - Marjane Hay Riad','bakery','Rabat','Marjane Hay Riad, Rabat','https://maps.firecrawl.dev/place/0xda7133dbe9fae3f%3A0xdc46ea7032d808e7','Google Maps listing at Marjane Hay Riad, coordinates 33.9542376,-6.8528455. The official LeMacaron website also lists Marjane Hay Riad as a point of sale. Public directory only; JIB partnership and pickup unverified.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:le-roissant-avenue-riad','Le Roissant - Avenue Riad','bakery','Rabat','7 Avenue Mahaj Riad Central, Secteur 9, 622 Avenue Riad, Rabat 10000','https://maps.firecrawl.dev/place/0xda713894952a74f%3A0xa97426c9d3551aa8','Google Maps operational listing. Coordinates 33.9609782,-6.8678363. Public directory only; partnership and pickup unverified.','verified_listing','unverified','approved_for_import')
  ON CONFLICT(batch_id,external_key) DO UPDATE SET
    store_name=EXCLUDED.store_name,category=EXCLUDED.category,city=EXCLUDED.city,area=EXCLUDED.area,
    source_url=EXCLUDED.source_url,evidence=EXCLUDED.evidence,coverage_status=EXCLUDED.coverage_status,
    partnership_status=EXCLUDED.partnership_status,approval_status=EXCLUDED.approval_status;

  SELECT id INTO v_lemacaron FROM public.catalog_import_stores
    WHERE external_key='maps-brand:lemacaron-maitre-artisan' AND store_name='LeMacaron Maitre Artisan'
    ORDER BY created_at DESC LIMIT 1;

  IF v_lemacaron IS NOT NULL THEN
    INSERT INTO public.catalog_import_products
      (import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
    VALUES
      (v_lemacaron,'lemacaron:box-6','Boîte de 6 Macarons','Coffrets de macarons',35,'public_listing','https://lemacaron-maroc.com/','approved_for_import'),
      (v_lemacaron,'lemacaron:box-12','Boîte de 12 Macarons','Coffrets de macarons',65,'public_listing','https://lemacaron-maroc.com/','approved_for_import'),
      (v_lemacaron,'lemacaron:box-24','Boîte de 24 Macarons','Coffrets de macarons',120,'public_listing','https://lemacaron-maroc.com/','approved_for_import')
    ON CONFLICT(import_store_id,external_key) DO UPDATE SET
      product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,
      price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
  END IF;
END $$;
