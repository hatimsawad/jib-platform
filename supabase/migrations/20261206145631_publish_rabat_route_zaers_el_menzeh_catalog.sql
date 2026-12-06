
ALTER TABLE public.catalog_import_batches DROP CONSTRAINT IF EXISTS catalog_import_batches_source_app_check;
ALTER TABLE public.catalog_import_batches ADD CONSTRAINT catalog_import_batches_source_app_check
 CHECK (source_app = ANY (ARRAY['dish','livry','glovo','yassir','kooul','google_maps','jib_manager']::text[]));

DROP POLICY IF EXISTS catalog_import_stores_anon_read ON public.catalog_import_stores;
CREATE POLICY catalog_import_stores_anon_read ON public.catalog_import_stores FOR SELECT TO anon
 USING (approval_status='approved_for_import');
DROP POLICY IF EXISTS catalog_import_stores_authenticated_read ON public.catalog_import_stores;
CREATE POLICY catalog_import_stores_authenticated_read ON public.catalog_import_stores FOR SELECT TO authenticated
 USING ((SELECT private.is_admin()) OR approval_status='approved_for_import');

DROP POLICY IF EXISTS catalog_import_products_anon_read ON public.catalog_import_products;
CREATE POLICY catalog_import_products_anon_read ON public.catalog_import_products FOR SELECT TO anon
 USING (approval_status='approved_for_import' AND EXISTS (
   SELECT 1 FROM public.catalog_import_stores s
   WHERE s.id=catalog_import_products.import_store_id AND s.approval_status='approved_for_import'
 ));
DROP POLICY IF EXISTS catalog_import_products_authenticated_read ON public.catalog_import_products;
CREATE POLICY catalog_import_products_authenticated_read ON public.catalog_import_products FOR SELECT TO authenticated
 USING ((SELECT private.is_admin()) OR (
   approval_status='approved_for_import' AND EXISTS (
     SELECT 1 FROM public.catalog_import_stores s
     WHERE s.id=catalog_import_products.import_store_id AND s.approval_status='approved_for_import'
   )
 ));

CREATE OR REPLACE VIEW public.customer_catalog_stores AS
 SELECT s.id,s.store_name,s.category,s.city,s.area,s.coverage_status,
   CASE WHEN s.external_key LIKE 'branch:%' THEN 'branch_listing' ELSE 'brand_listing' END AS listing_type,
   s.partnership_status
 FROM public.catalog_import_stores s
 WHERE s.approval_status='approved_for_import';

CREATE OR REPLACE VIEW public.customer_catalog_products AS
 SELECT p.id,p.import_store_id,p.product_name,p.category,p.observed_price_mad,p.jib_price_mad,p.price_source_status
 FROM public.catalog_import_products p
 JOIN public.catalog_import_stores s ON s.id=p.import_store_id
 WHERE p.approval_status='approved_for_import' AND s.approval_status='approved_for_import';

GRANT SELECT ON public.customer_catalog_stores TO anon,authenticated;
GRANT SELECT ON public.customer_catalog_products TO anon,authenticated;

DO $$
DECLARE v_batch uuid; v_yoka uuid; v_paul uuid;
BEGIN
 INSERT INTO public.catalog_import_batches(source_app,city_scope,source_url,completeness,notes)
 VALUES('google_maps','Rabat - Route des Zaërs and El Menzeh','https://maps.firecrawl.dev/search?q=Rabat+Route+des+Zaers+El+Menzeh','store_list',
 'Google Maps listings for Route des Zaërs / Label''Gallery and El Menzeh / Galeries Indigo. Public directory inclusion only; partnership status remains unverified.')
 ON CONFLICT(source_app,city_scope,source_url) DO UPDATE SET notes=EXCLUDED.notes RETURNING id INTO v_batch;

 INSERT INTO public.catalog_import_stores(batch_id,external_key,store_name,category,city,area,source_url,evidence,coverage_status,partnership_status,approval_status)
 VALUES (v_batch,'maps-brand:nespresso','Nespresso','retail','Rabat','Route des Zaërs, Label''Gallery, Km 3.5','https://maps.firecrawl.dev/place/0xda76b5ec3435763%3A0x71eeee2ca082938c','Google Maps listing at Label''Gallery, Km 3, Rif et Route des Zaers. Coordinates 33.9740414,-6.8293603. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:terre-et-terroir','Terre Et Terroir','grocery','Rabat','5 Route des Zaërs, Label''Gallery, Km 3','https://maps.firecrawl.dev/place/0xda76b15ec48eed9%3A0xb949f6144c37e15e','Google Maps listing at KM 3, 5 Route des Zaers. Coordinates 33.9743042,-6.8291433. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:neuhaus-chocolates','Neuhaus Chocolates','retail','Rabat','Ex Route Zaers, Avenue Mohammed VI, Rabat','https://maps.firecrawl.dev/place/0xda76b04cc7bc507%3A0x927eab104804fd19','Google Maps listing at ex Route Zaers, Avenue Mohammed VI. Coordinates 33.974243,-6.829288. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:cafes-carrion','Cafés Carrion','cafe','Rabat','Les Galeries Indigo, Avenue Mohammed VI, El Menzeh','https://maps.firecrawl.dev/place/0xda7119f2e9f6cf1%3A0x8e86a3d678d7b5c3','Google Maps listing in Les Galeries Indigo. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:sirocco-store','Sirocco Store','retail','Rabat','Les Galeries Indigo, Avenue Mohammed VI, El Menzeh','https://maps.firecrawl.dev/place/0xda711d7c213699f%3A0x399c6a7a076941cd','Google Maps listing at Les Galeries Indigo. Coordinates 33.8729384,-6.8510979. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:supermarche-el-menzeh','Supermarché El Menzeh','grocery','Rabat','V44W+M5G, Centre Commune El Menzeh','https://maps.firecrawl.dev/place/0xda7114188b4e0a7%3A0x4ae2d5cf4d6b0f3b','Google Maps listing in Centre Commune El Menzeh. Coordinates 33.8566784,-6.8545494. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:cafe-le-comptoir','Café Le Comptoir','cafe','Rabat','Centre Commune El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711006ec2e89d%3A0x53b383dee0124a5a','Google Maps listing in the El Menzeh corridor. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:cafe-el-menzeh','Café El Menzeh','cafe','Rabat','Centre Commune El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711409cae2c87%3A0xf43e6f8413e21e59','Google Maps listing in Centre Commune El Menzeh. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:le-palais-gourmand','Le Palais Gourmand','restaurant','Rabat','V49W+F5C, Centre Commune El Menzeh','https://maps.firecrawl.dev/place/0xda711de884ecc01%3A0xbe13bb10a6b823e4','Google Maps listing in Centre Commune El Menzeh. Coordinates 33.8686833,-6.8546116. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:dominos-pizza','Domino''s Pizza','restaurant','Rabat','Villa 1, 9 Avenue Mohammed VI, Ouled Mbarek El Menzeh','https://maps.firecrawl.dev/place/0xda711002c88be19%3A0x708e59e309b8f17d','Google Maps listing in Ouled Mbarek El Menzeh. Coordinates 33.8729652,-6.8507987. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:michwat-ahmed-jawhara','Michwat Ahmed Jawhara','restaurant','Rabat','V4CW+XWG, Ouled Mbarek El Menzeh','https://maps.firecrawl.dev/place/0xda7115f6b2a180d%3A0xa2924abdde926bb1','Google Maps listing in Ouled Mbarek El Menzeh. Coordinates 33.8724309,-6.8526836. Public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import'),
    (v_batch,'maps-brand:aswak-assalam-mehdi-ben-barka','Aswak Assalam','grocery','Rabat','W4XJ+89C, Avenue Mehdi Ben Barka, Rabat','https://maps.firecrawl.dev/place/0xda71325052627f9%3A0x42436605730a80fc','Google Maps listing at Avenue Mehdi Ben Barka, Rabat. Coordinates 33.9483083,-6.8691194. Nearby corridor listing; public directory only; no JIB partnership confirmed.','brand_list_only','unverified','approved_for_import')
 ON CONFLICT(batch_id,external_key) DO UPDATE SET store_name=EXCLUDED.store_name,category=EXCLUDED.category,city=EXCLUDED.city,area=EXCLUDED.area,source_url=EXCLUDED.source_url,evidence=EXCLUDED.evidence,coverage_status=EXCLUDED.coverage_status,partnership_status=EXCLUDED.partnership_status,approval_status=EXCLUDED.approval_status;

 INSERT INTO public.catalog_import_stores(batch_id,external_key,store_name,category,city,area,source_url,evidence,coverage_status,partnership_status,approval_status)
 VALUES (v_batch,'branch:paul-route-zaers','PAUL - Route des Zaërs','bakery','Rabat','Km 3.5, Route des Zaërs, Label''Gallery, Rabat','https://maps.firecrawl.dev/place/0xda76b0937cae679%3A0xbcf0bfa908e502d6','Google Maps listing for PAUL at Label''Gallery, Km 3.5 Route des Zaers. Coordinates 33.9742922,-6.8291375. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:marjane-market-el-menzeh','Marjane Market - El Menzeh','grocery','Rabat','Quiada, Centre Commune El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711005ab58031%3A0xa292d63b2f37c8da','Google Maps listing for Marjane Market in Centre Commune El Menzeh. Coordinates 33.8571868,-6.857349. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:yoka-sushi-el-menzeh','YOKA Sushi - Galeries Indigo','restaurant','Rabat','Les Galeries Indigo, Avenue Mohammed VI, El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda71100275d2deb%3A0x79aaee8fa025dfe8','Google Maps listing in Galeries Indigo. Coordinates 33.8730819,-6.8511293. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:dune-creme-el-menzeh','Dune & Crème - Galeries Indigo','bakery','Rabat','Les Galeries Indigo, Rabat','https://maps.firecrawl.dev/place/0xda7111b7e6e0c37%3A0x57c7934dd20d7bf2','Google Maps listing in Les Galeries Indigo. Coordinates 33.8732115,-6.8508371. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:latium-el-menzeh','Latium - El Menzeh','restaurant','Rabat','Villa 1, 9 Avenue Mohammed VI, Ouled Mbarek El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711001eda9541%3A0xc5b0543c61164ec3','Google Maps listing in El Menzeh. Coordinates 33.8730668,-6.8506106. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:jeff-la-frite-el-menzeh','Jeff la Frite - Galeries Indigo','restaurant','Rabat','Centre Commercial Les Galeries Indigo, El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711b8734deae3%3A0xc95b7e9e487bb48c','Google Maps listing in Les Galeries Indigo. Coordinates 33.8731156,-6.8509391. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:cafes-carrion-el-menzeh','Cafés Carrion - Galeries Indigo','cafe','Rabat','Les Galeries Indigo, Avenue Mohammed VI, El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda7119f2e9f6cf1%3A0x8e86a3d678d7b5c3','Google Maps listing in Les Galeries Indigo. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:sirocco-store-el-menzeh','Sirocco Store - Galeries Indigo','retail','Rabat','Les Galeries Indigo, Avenue Mohammed VI, El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711d7c213699f%3A0x399c6a7a076941cd','Google Maps listing at Les Galeries Indigo. Coordinates 33.8729384,-6.8510979. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:supermarche-el-menzeh','Supermarché El Menzeh - Centre Commune El Menzeh','grocery','Rabat','V44W+M5G, Centre Commune El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda7114188b4e0a7%3A0x4ae2d5cf4d6b0f3b','Google Maps listing in Centre Commune El Menzeh. Coordinates 33.8566784,-6.8545494. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:cafe-le-comptoir-el-menzeh','Café Le Comptoir - El Menzeh','cafe','Rabat','Centre Commune El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711006ec2e89d%3A0x53b383dee0124a5a','Google Maps listing in El Menzeh corridor. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:cafe-el-menzeh','Café El Menzeh - Centre Commune El Menzeh','cafe','Rabat','Centre Commune El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711409cae2c87%3A0xf43e6f8413e21e59','Google Maps listing in Centre Commune El Menzeh. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:le-palais-gourmand-el-menzeh','Le Palais Gourmand - El Menzeh','restaurant','Rabat','V49W+F5C, Centre Commune El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711de884ecc01%3A0xbe13bb10a6b823e4','Google Maps listing in Centre Commune El Menzeh. Coordinates 33.8686833,-6.8546116. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:dominos-pizza-el-menzeh','Domino''s Pizza - Galeries Indigo','restaurant','Rabat','Villa 1, 9 Avenue Mohammed VI, Ouled Mbarek El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda711002c88be19%3A0x708e59e309b8f17d','Google Maps listing in El Menzeh. Coordinates 33.8729652,-6.8507987. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:michwat-ahmed-jawhara-el-menzeh','Michwat Ahmed Jawhara - El Menzeh','restaurant','Rabat','V4CW+XWG, Ouled Mbarek El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda7115f6b2a180d%3A0xa2924abdde926bb1','Google Maps listing in Ouled Mbarek El Menzeh. Coordinates 33.8724309,-6.8526836. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:nespresso-zaers','Nespresso - Point de Vente Zaer','retail','Rabat','Km 3, Rif et Route des Zaërs, Label''Gallery, Rabat','https://maps.firecrawl.dev/place/0xda76b5ec3435763%3A0x71eeee2ca082938c','Google Maps listing at Label''Gallery, Km 3 Route des Zaers. Coordinates 33.9740414,-6.8293603. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:terre-et-terroir-zaers','Terre Et Terroir - Route des Zaërs','grocery','Rabat','KM 3, 5 Route des Zaërs, Rabat','https://maps.firecrawl.dev/place/0xda76b15ec48eed9%3A0xb949f6144c37e15e','Google Maps listing at KM 3, 5 Route des Zaers. Coordinates 33.9743042,-6.8291433. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:neuhaus-chocolates-zaers','Neuhaus Chocolates - Route des Zaërs','retail','Rabat','Ex Route Zaers, Avenue Mohammed VI, Rabat','https://maps.firecrawl.dev/place/0xda76b04cc7bc507%3A0x927eab104804fd19','Google Maps listing at ex Route Zaers, Avenue Mohammed VI. Coordinates 33.974243,-6.829288. Public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import'),
    (v_batch,'branch:aswak-assalam-mehdi-ben-barka','Aswak Assalam - Avenue Mehdi Ben Barka','grocery','Rabat','W4XJ+89C, Avenue Mehdi Ben Barka, Rabat','https://maps.firecrawl.dev/place/0xda71325052627f9%3A0x42436605730a80fc','Google Maps listing at Avenue Mehdi Ben Barka. Coordinates 33.9483083,-6.8691194. Nearby corridor listing; public directory only; partnership and operational pickup not confirmed.','verified_listing','unverified','approved_for_import')
 ON CONFLICT(batch_id,external_key) DO UPDATE SET store_name=EXCLUDED.store_name,category=EXCLUDED.category,city=EXCLUDED.city,area=EXCLUDED.area,source_url=EXCLUDED.source_url,evidence=EXCLUDED.evidence,coverage_status=EXCLUDED.coverage_status,partnership_status=EXCLUDED.partnership_status,approval_status=EXCLUDED.approval_status;

 SELECT id INTO v_yoka FROM public.catalog_import_stores WHERE external_key='yoka-sushi' AND store_name='YOKA Sushi' ORDER BY created_at DESC LIMIT 1;
 SELECT id INTO v_paul FROM public.catalog_import_stores WHERE external_key='paul' AND store_name='PAUL' ORDER BY created_at DESC LIMIT 1;

 IF v_yoka IS NOT NULL THEN
  INSERT INTO public.catalog_import_products(import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
  VALUES (v_yoka,'yoka:california-lovers','California lovers','Assortiments',145,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:hot-roll','Hot Roll','Assortiments',180,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:yoka-royal','Yoka Royal','Assortiments',200,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:yoka-slim','Yoka Slim','Assortiments',99,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:season-roll','Season roll','Assortiments',165,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:old-school','Old school','Assortiments',190,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:funky-japs','Funky Japs','Assortiments',180,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:big-roll','Big Roll','Assortiments',290,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:miso','Miso','Soupes',30,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:soupe-sakana','Soupe Sakana','Soupes',46,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:soupe-ebi-tofu','Soupe Ebi Tofu','Soupes',50,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:yoka-salade','Yoka Salade','Salades',40,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:sea-salade','Sea Salade','Salades',60,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:poke-salmon','Poke salmon','Poke Bowls',85,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:poke-beef','Poke beef','Poke Bowls',80,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:poke-crevette','Poke crevette','Poke Bowls',85,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:poke-poulet-crispy','Poke poulet crispy','Poke Bowls',80,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:shakemaki','Shakemaki','Makis',30,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:saumon-cheese','Saumon cheese','Makis',36,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:ebi','Ebi','Sushis',30,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:boston-roll','Boston Roll','Yoka Rolls',42,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:crunchy','Crunchy','Yoka frits',40,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:tempura-yoka','Tempura Yoka','Tempura',60,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:tempura-crevettes','Tempura Crevettes','Soupes',45,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:tacos-mexico','Tacos Mexico','Tacos Sushi',50,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:don-buri-spicy-beef','Don buri Spicy beef','Donburi',80,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:brochettes-mixtes','Brochettes mixtes','Brochettes',69,'public_listing','https://yokasushi.com/la-carte/','approved_for_import'),
  (v_yoka,'yoka:rouleaux-printemps-exotique','Rouleaux de printemps exotique','Rouleaux de printemps',52,'public_listing','https://yokasushi.com/la-carte/','approved_for_import')
  ON CONFLICT(import_store_id,external_key) DO UPDATE SET product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
 END IF;

 IF v_paul IS NOT NULL THEN
  INSERT INTO public.catalog_import_products(import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
  VALUES (v_paul,'paul-official:business-saumon-agrumes','Plateau business saumon agrumes','Traiteur',198,'public_listing','https://strapi-do-space.fra1.digitaloceanspaces.com/PAUL_Catering_catalogue_WEBSITE_1558049d23.pdf','approved_for_import'),
  (v_paul,'paul-official:business-poulet-campagnard','Plateau business poulet campagnard','Traiteur',198,'public_listing','https://strapi-do-space.fra1.digitaloceanspaces.com/PAUL_Catering_catalogue_WEBSITE_1558049d23.pdf','approved_for_import'),
  (v_paul,'paul-official:business-boeuf-champignons','Plateau business émincé de bœuf aux champignons','Traiteur',198,'public_listing','https://strapi-do-space.fra1.digitaloceanspaces.com/PAUL_Catering_catalogue_WEBSITE_1558049d23.pdf','approved_for_import'),
  (v_paul,'paul-official:coffret-gourmand','Le coffret Gourmand','Traiteur',95,'public_listing','https://strapi-do-space.fra1.digitaloceanspaces.com/PAUL_Catering_catalogue_WEBSITE_1558049d23.pdf','approved_for_import'),
  (v_paul,'paul-official:coffret-plaisir','Le coffret plaisir','Traiteur',70,'public_listing','https://strapi-do-space.fra1.digitaloceanspaces.com/PAUL_Catering_catalogue_WEBSITE_1558049d23.pdf','approved_for_import'),
  (v_paul,'paul-official:baguette-nordique','Baguette nordique 250 g','Pains nordiques',NULL,'not_public','https://paul-maroc.com/pain-paul','approved_for_import'),
  (v_paul,'paul-official:pain-nordique','Pain nordique 400 g','Pains nordiques',NULL,'not_public','https://paul-maroc.com/pain-paul','approved_for_import'),
  (v_paul,'paul-official:benoiton-nordique','Benoiton nordique','Pains nordiques',NULL,'not_public','https://paul-maroc.com/pain-paul','approved_for_import')
  ON CONFLICT(import_store_id,external_key) DO UPDATE SET product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
 END IF;

 UPDATE public.catalog_import_stores SET source_url='https://www.yokasushi.com/',
  evidence=concat_ws(E'\n',evidence,'Official product catalog: https://yokasushi.com/la-carte/')
 WHERE external_key='yoka-sushi' AND store_name='YOKA Sushi';
END $$;
