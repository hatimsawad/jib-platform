-- Seed Nespresso Morocco products from the official Nespresso Morocco site.
DO $$
DECLARE v_store uuid;
BEGIN
  SELECT id INTO v_store
  FROM public.catalog_import_stores
  WHERE external_key='maps-brand:nespresso' AND store_name='Nespresso'
  ORDER BY created_at DESC LIMIT 1;

  IF v_store IS NOT NULL THEN
    INSERT INTO public.catalog_import_products
      (import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
    VALUES
      (v_store,'nespresso:blueberry-cheesecake-original','Blueberry Cheesecake Flavoured - Original','Cafés Original',78,'public_listing','https://www.nespresso.com/ma/fr/coffee-capsules/original/blueberry-cheesecake-lungo-coffee-capsules','approved_for_import'),
      (v_store,'nespresso:hazelnut-brownie-original','Hazelnut Brownie Flavoured - Original','Cafés Original',78,'public_listing','https://www.nespresso.com/ma/fr/coffee-capsules/original/hazelnut-brownie-flavoured','approved_for_import'),
      (v_store,'nespresso:crystal-spark-espresso','Crystal Spark Espresso','Cafés Original',78,'public_listing','https://www.nespresso.com/ma/fr/coffee-capsules/original/festive-crystal-spark-espresso-ol','approved_for_import'),
      (v_store,'nespresso:blueberry-cheesecake-vertuo','Blueberry Cheesecake Flavoured - Vertuo','Cafés Vertuo',98,'public_listing','https://www.nespresso.com/ma/fr/coffee-capsules/vertuo/blueberry-cheesecake-coffee-capsules','approved_for_import'),
      (v_store,'nespresso:hazelnut-brownie-vertuo','Hazelnut Brownie Flavoured - Vertuo','Cafés Vertuo',98,'public_listing','https://www.nespresso.com/ma/fr/coffee-capsules/vertuo/festive-collection-hazelnut-brownie-vertuo-coffee-capsule','approved_for_import'),
      (v_store,'nespresso:barista-mixology-glasses','Barista Mixology Glasses, Large','Accessoires',269,'public_listing','https://www.nespresso.com/ma/fr/accessories/barista-mixology-glasses-small-1','approved_for_import'),
      (v_store,'nespresso:pumpkin-spice-cake','Pumpkin Spice Cake','Cafés Original',75,'public_listing','https://www.nespresso.com/ma/fr/coffee-capsules/original/pumpkin-spice-cake-original-new-1','approved_for_import'),
      (v_store,'nespresso:signature-mug-large','Signature Mug Large','Accessoires',299,'public_listing','https://www.nespresso.com/ma/fr/accessories/signature-mug-large','approved_for_import'),
      (v_store,'nespresso:maple-pecan','Maple Pecan','Cafés Vertuo',94,'public_listing','https://www.nespresso.com/ma/fr/coffee-capsules/vertuo/maple-pecan','approved_for_import'),
      (v_store,'nespresso:essenza-mini-white','Essenza Mini White','Machines Original',1699,'public_listing','https://www.nespresso.com/ma/fr/coffee-machines/original/essenza-mini-c','approved_for_import'),
      (v_store,'nespresso:travel-mug-large-pumpkin-spice','Travel Mug, Large Pumpkin Spice','Accessoires',270,'public_listing','https://www.nespresso.com/ma/fr/accessories/travel-mug-large-pumpkin-spice','approved_for_import')
    ON CONFLICT(import_store_id,external_key) DO UPDATE SET
      product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,
      price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
  END IF;
END $$;
