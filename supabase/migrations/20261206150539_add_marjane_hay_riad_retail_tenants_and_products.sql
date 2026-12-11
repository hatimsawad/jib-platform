DO $$
DECLARE v_batch uuid; v_electro uuid; v_yves uuid; v_nys uuid; v_marwa uuid; v_king uuid; v_yozi uuid;
BEGIN
 INSERT INTO public.catalog_import_batches(source_app,city_scope,source_url,completeness,notes)
 VALUES('google_maps','Rabat - Route des Zaërs and El Menzeh','https://maps.firecrawl.dev/search?q=Rabat+Route+des+Zaers+El+Menzeh','store_list',
 'Additional Google Maps-confirmed retail tenants at Marjane Hay Riad and Galeries Indigo; public directory only, not proof of JIB partnerships.')
 ON CONFLICT(source_app,city_scope,source_url) DO UPDATE SET notes=EXCLUDED.notes RETURNING id INTO v_batch;

 INSERT INTO public.catalog_import_stores(batch_id,external_key,store_name,category,city,area,source_url,evidence,coverage_status,partnership_status,approval_status)
 VALUES
 (v_batch,'maps-brand:electroplanet','Electroplanet','electronics','Rabat','Galerie Commercial Marjane Hay Riad, Autoroute Rabat-Tanger','https://www.electroplanet.ma/','Google Maps operational listing at Galerie Commercial Marjane Hay Riad. Coordinates 33.9529336,-6.8541323; official store site electroplanet.ma. Public directory only; JIB partnership unverified.','brand_list_only','unverified','approved_for_import'),
 (v_batch,'maps-brand:orange','Orange','retail','Rabat','Centre Commercial Marjane Hay Riad, Rabat','https://www.orange.ma/','Google Maps operational listing at Centre Commercial Marjane Hay Riad. Coordinates 33.954118,-6.852981; official Orange Maroc website. Public directory only; partnership unverified.','brand_list_only','unverified','approved_for_import'),
 (v_batch,'maps-brand:nys-collection-eyewear','NYS Collection Eyewear','optics','Rabat','Centre Commercial Marjane Hay Riad, 9 Rocade de Rabat','https://nyscollection.ma/','Google Maps operational listing in Marjane Hay Riad. Coordinates 33.9539115,-6.8530811; official NYS Morocco store. Public directory only; partnership unverified.','brand_list_only','unverified','approved_for_import'),
 (v_batch,'maps-brand:marwa','Marwa','fashion','Rabat','Marjane Hay Riad, Rabat','https://www.marwa.com/','Google Maps operational listing in the Marjane Hay Riad retail gallery. Official Marwa Morocco product catalog. Public directory only; partnership unverified.','brand_list_only','unverified','approved_for_import'),
 (v_batch,'maps-brand:yves-rocher','Yves Rocher','beauty','Rabat','Centre Commercial Marjane Hay Riad, 9 Rocade de Rabat','https://www.yves-rocher.ma/','Google Maps operational listing in Centre Commercial Marjane Hay Riad. Coordinates 33.954026,-6.85398; official Yves Rocher Morocco site. Public directory only; partnership unverified.','brand_list_only','unverified','approved_for_import'),
 (v_batch,'maps-brand:king-jouet','King Jouet','toys','Rabat','Centre Commercial Marjane Hay Riad, 9 Rocade de Rabat','https://king-jouet.ma/','Google Maps operational listing in Centre Commercial Marjane Hay Riad. Coordinates 33.9534531,-6.8540016; official King Jouet Morocco site. Public directory only; partnership unverified.','brand_list_only','unverified','approved_for_import'),
 (v_batch,'maps-brand:yozi-market','Yozi Market','grocery','Rabat','Les Galeries Indigo, N 4, El Menzeh, Rabat','https://www.yozimarket.com/','Google Maps operational listing inside Les Galeries Indigo. Coordinates 33.8729463,-6.8508527; official Yozi Market online catalog. Public directory only; partnership unverified.','brand_list_only','unverified','approved_for_import'),
 (v_batch,'branch:electroplanet-marjane-hay-riad','Electroplanet - Marjane Hay Riad','electronics','Rabat','Galerie Commercial Marjane Hay Riad, Autoroute Rabat-Tanger, Rabat','https://maps.firecrawl.dev/place/0xda7134858a6d019%3A0x15eed9b9f7ca8d76','Google Maps operational listing; coordinates 33.9529336,-6.8541323; phone 080-2010102. Public directory only; pickup and JIB partnership unverified.','verified_listing','unverified','approved_for_import'),
 (v_batch,'branch:orange-marjane-hay-riad','Orange - Marjane Hay Riad','retail','Rabat','Centre Commercial Marjane Hay Riad, Rabat','https://maps.firecrawl.dev/place/0xda7135144e7ccdd%3A0x84508370ffc0cccb','Google Maps operational listing; coordinates 33.954118,-6.852981. Public directory only; pickup and JIB partnership unverified.','verified_listing','unverified','approved_for_import'),
 (v_batch,'branch:nys-collection-marjane-hay-riad','NYS Collection Eyewear - Marjane Hay Riad','optics','Rabat','Centre Commercial Marjane Hay Riad, 9 Rocade de Rabat','https://maps.firecrawl.dev/place/0xda713627e5c4119%3A0x2030b42c849027d9','Google Maps operational listing; coordinates 33.9539115,-6.8530811. Public directory only; pickup and JIB partnership unverified.','verified_listing','unverified','approved_for_import'),
 (v_batch,'branch:marwa-marjane-hay-riad','Marwa - Marjane Hay Riad','fashion','Rabat','Marjane Hay Riad, Rabat','https://maps.firecrawl.dev/place/0xda713a4988f98c5%3A0x603221c3bf9adfaa','Google Maps operational listing; coordinates 33.9534025,-6.8536365. Public directory only; pickup and JIB partnership unverified.','verified_listing','unverified','approved_for_import'),
 (v_batch,'branch:yves-rocher-marjane-hay-riad','Yves Rocher - Marjane Hay Riad','beauty','Rabat','Centre Commercial Marjane Hay Riad, 9 Rocade de Rabat','https://maps.firecrawl.dev/place/0xda7132bffffffff%3A0xa9b02f79de7ddb15','Google Maps operational listing; coordinates 33.954026,-6.85398; official Yves Rocher store page. Public directory only; pickup and JIB partnership unverified.','verified_listing','unverified','approved_for_import'),
 (v_batch,'branch:king-jouet-marjane-hay-riad','King Jouet - Marjane Hay Riad','toys','Rabat','Centre Commercial Marjane Hay Riad, 9 Rocade de Rabat','https://maps.firecrawl.dev/place/0xda713f77c74d89d%3A0x95064c264cc7f703','Google Maps operational listing; coordinates 33.9534531,-6.8540016; phone 05 37 65 58 14. Public directory only; pickup and JIB partnership unverified.','verified_listing','unverified','approved_for_import'),
 (v_batch,'branch:nespresso-hay-riad','Nespresso - Point de Vente Hay Riad','retail','Rabat','Galerie Commercial Marjane Hay Riad, Autoroute Rabat-Tanger, Rabat','https://maps.firecrawl.dev/place/0xda7138ef10e8e81%3A0x3996f38721398569','Google Maps operational listing; coordinates 33.9530259,-6.8541568; phone 080-1007702; official Nespresso shopfinder confirms the Hay Riad pop-up. Public directory only; pickup and JIB partnership unverified.','verified_listing','unverified','approved_for_import'),
 (v_batch,'branch:yozi-market-galeries-indigo','Yozi Market - Galeries Indigo','grocery','Rabat','Les Galeries Indigo, N 4, El Menzeh, Rabat','https://maps.firecrawl.dev/place/0xda76d35b73db7ff%3A0xca4d98b3a3e8205c','Google Maps operational listing; coordinates 33.8729463,-6.8508527; phone 06 68 14 15 95; official Yozi Market catalog available online. Public directory only; pickup and JIB partnership unverified.','verified_listing','unverified','approved_for_import')
 ON CONFLICT(batch_id,external_key) DO UPDATE SET store_name=EXCLUDED.store_name,category=EXCLUDED.category,city=EXCLUDED.city,area=EXCLUDED.area,source_url=EXCLUDED.source_url,evidence=EXCLUDED.evidence,coverage_status=EXCLUDED.coverage_status,partnership_status=EXCLUDED.partnership_status,approval_status=EXCLUDED.approval_status;

 SELECT id INTO v_electro FROM public.catalog_import_stores WHERE external_key='maps-brand:electroplanet' ORDER BY created_at DESC LIMIT 1;
 SELECT id INTO v_yves FROM public.catalog_import_stores WHERE external_key='maps-brand:yves-rocher' ORDER BY created_at DESC LIMIT 1;
 SELECT id INTO v_nys FROM public.catalog_import_stores WHERE external_key='maps-brand:nys-collection-eyewear' ORDER BY created_at DESC LIMIT 1;
 SELECT id INTO v_marwa FROM public.catalog_import_stores WHERE external_key='maps-brand:marwa' ORDER BY created_at DESC LIMIT 1;
 SELECT id INTO v_king FROM public.catalog_import_stores WHERE external_key='maps-brand:king-jouet' ORDER BY created_at DESC LIMIT 1;
 SELECT id INTO v_yozi FROM public.catalog_import_stores WHERE external_key='maps-brand:yozi-market' ORDER BY created_at DESC LIMIT 1;

 IF v_electro IS NOT NULL THEN
 INSERT INTO public.catalog_import_products(import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
 VALUES (v_electro,'electro:krups-ea8150','Krups Espresso EA8150 Fully Auto Display','Machines à café',4999,'public_listing','https://www.electroplanet.ma/p2548095-krups-ea8150.html','approved_for_import'),
 (v_electro,'electro:krups-sensation-milk','Krups Espresso Sensation Milk EA912E10','Machines à café',4299,'public_listing','https://www.electroplanet.ma/p3156592-espresso-sensation-milk-alu-blk-ea912e10-krups.html','approved_for_import'),
 (v_electro,'electro:ariete-broyeur-1318','Ariete Machine à café avec broyeur 1318 Blanc','Machines à café',2599,'public_listing','https://www.electroplanet.ma/p3076508-machine-a-cafe-avec-broyeur-1318-blanc-ariete.html','approved_for_import'),
 (v_electro,'electro:ufesa-treviso','Ufesa Machine à café Treviso 20 bars 1050W','Machines à café',999,'public_listing','https://www.electroplanet.ma/p3042873-machine-a-cafe-treviso-20bars-1050w-noir-ufesa.html','approved_for_import'),
 (v_electro,'electro:elexia-bouilloire-552','Elexia Bouilloire ELX-KT-552 1.8L','Bouilloires',79,'public_listing','https://www.electroplanet.ma/p3110300-bouilloire-elx-kt-552-1-8l-1500w-slv-elexia.html','approved_for_import'),
 (v_electro,'electro:elexia-bouilloire-931','Elexia Bouilloire ELX-KT-931 1.7L','Bouilloires',139,'public_listing','https://www.electroplanet.ma/p2977964-elexia-bouilloire-elx-kt931-1-7l-noir.html','approved_for_import'),
 (v_electro,'electro:elexia-bouilloire-551','Elexia Bouilloire ELX-KT-551 Noir','Bouilloires',119,'public_listing','https://www.electroplanet.ma/p3107170-bouilloire-elx-kt-551-noir-elexia.html','approved_for_import'),
 (v_electro,'electro:taurus-bouteille-isotherme','Taurus Bouteille isotherme 0.5L','Accessoires cuisine',69,'public_listing','https://www.electroplanet.ma/p2967108-taurus-bouteille-isotherme-0-5l.html','approved_for_import'),
 (v_electro,'electro:taurus-carafe-ocean','Taurus Carafe isotherme Ocean 1L','Accessoires cuisine',109,'public_listing','https://www.electroplanet.ma/p3026877-carafe-isotherme-ocean-1lt-taurus.html','approved_for_import'),
 (v_electro,'electro:tefal-thermoss-campo','Tefal Thermoss Campo 1L','Accessoires cuisine',289,'public_listing','https://www.electroplanet.ma/p2553341-tefal-thermoss-campo-k3032014-pichet-qp-1.html','approved_for_import'),
 (v_electro,'electro:huawei-matepad-se11','Huawei MatePad SE 11 4+128GB WiFi + Free M-Pen Lite','Tablettes',2999,'public_listing','https://www.electroplanet.ma/p3088311-matepad-se-11-4-128gb-wifi-free-m-pen-lite-huawei.html','approved_for_import'),
 (v_electro,'electro:huawei-watch-gt7-41','Huawei Watch GT7 41mm Grey Composite Leather Strap','Montres connectées',2999,'public_listing','https://www.electroplanet.ma/p3153134-watch-gt7-41mm-grey-composite-leather-strap-huawe.html','approved_for_import'),
 (v_electro,'electro:huawei-watch-gt7-46-blue','Huawei Watch GT7 46mm Blue and White Fluoro Strap','Montres connectées',2999,'public_listing','https://www.electroplanet.ma/p3153131-watch-gt7-46mm-blue-and-white-fluoro-strap-huawei.html','approved_for_import'),
 (v_electro,'electro:huawei-watch-gt7-46-black','Huawei Watch GT7 46mm Black Fluoro Strap','Montres connectées',2999,'public_listing','https://www.electroplanet.ma/p3153130-watch-gt7-46mm-black-fluoro-strap-huawei.html','approved_for_import'),
 (v_electro,'electro:huawei-matepad-115','Huawei MatePad 11.5 Purple 8G/256G + Free Pencil','Tablettes',6799,'public_listing','https://www.electroplanet.ma/p3103535-matepad-11-5-purple-8g-256g-free-pencil-huawei.html','approved_for_import')
 ON CONFLICT(import_store_id,external_key) DO UPDATE SET product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
 END IF;
IF v_yves IS NOT NULL THEN
 INSERT INTO public.catalog_import_products(import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
 VALUES (v_yves,'yves:serum-thermoprotecteur','Sérum Thermoprotecteur Restructurant 100 ml','Soins cheveux',105,'public_listing','https://www.yves-rocher.ma/serum_thermoprotecteur_restructurant','approved_for_import'),
 (v_yves,'yves:shampooing-reconstituant','Shampooing Reconstituant 300 ml','Soins cheveux',79,'public_listing','https://www.yves-rocher.ma/shampooing_reconstituant','approved_for_import'),
 (v_yves,'yves:masque-reparateur','Masque Réparateur 200 ml','Soins cheveux',99,'public_listing','https://www.yves-rocher.ma/masque_reparateur','approved_for_import')
 ON CONFLICT(import_store_id,external_key) DO UPDATE SET product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
 END IF;
IF v_nys IS NOT NULL THEN
 INSERT INTO public.catalog_import_products(import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
 VALUES (v_nys,'nys:elton-street','Elton Street NP','Lunettes de soleil',300,'public_listing','https://nyscollection.ma/products/elton-street','approved_for_import'),
 (v_nys,'nys:amboy-street','Amboy Street','Lunettes de soleil',300,'public_listing','https://nyscollection.ma/products/rector-street-1','approved_for_import'),
 (v_nys,'nys:sullivan-street','Sullivan Street','Lunettes de soleil',300,'public_listing','https://nyscollection.ma/products/sullivan-street','approved_for_import'),
 (v_nys,'nys:juniper-boulevard','Juniper Boulevard','Lunettes de soleil',300,'public_listing','https://nyscollection.ma/products/juniper-boulevard','approved_for_import'),
 (v_nys,'nys:lawrence-street','Lawrence Street','Lunettes de soleil',300,'public_listing','https://nyscollection.ma/products/lawrence-street-1','approved_for_import'),
 (v_nys,'nys:barkley-avenue','Barkley Avenue','Lunettes de soleil',400,'public_listing','https://nyscollection.ma/products/barkley-avenue','approved_for_import')
 ON CONFLICT(import_store_id,external_key) DO UPDATE SET product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
 END IF;
IF v_marwa IS NOT NULL THEN
 INSERT INTO public.catalog_import_products(import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
 VALUES (v_marwa,'marwa:manteau-ceinture-col-fourrure','Manteau ceinturé à col fourrure','Manteaux',399,'public_listing','https://www.marwa.com/e-shop/vetements/manteaux/m948h27-manteaux.html','approved_for_import'),
 (v_marwa,'marwa:manteau-mi-long-effet-fourrure','Manteau mi-long effet fourrure','Manteaux',499,'public_listing','https://www.marwa.com/e-shop/vetements/manteaux/m937-b-h27-manteau.html','approved_for_import'),
 (v_marwa,'marwa:manteau-col-fourrure-boutons','Manteau mi-long à col fourrure et boutons','Manteaux',349,'public_listing','https://www.marwa.com/e-shop/vetements/manteaux/m953h27-manteau.html','approved_for_import'),
 (v_marwa,'marwa:manteau-anthracite-col-fourrure','Manteau mi-long à col fourrure et boutons - Anthracite','Manteaux',349,'public_listing','https://www.marwa.com/e-shop/vetements/manteaux/m952h27-manteau.html','approved_for_import'),
 (v_marwa,'marwa:manteau-cape-ceinture','Manteau cape ceinturé à manches avec fourrure','Manteaux',229,'public_listing','https://www.marwa.com/e-shop/vetements/manteaux/m939-c-h27-manteau.html','approved_for_import'),
 (v_marwa,'marwa:cape-courte-poignets-fourrure','Cape courte ceinturée à poignets en fourrure','Manteaux',229,'public_listing','https://www.marwa.com/e-shop/vetements/manteaux/m939-b-h27-manteau.html','approved_for_import'),
 (v_marwa,'marwa:manteau-long-col-tailleur','Manteau long à col tailleur et bouton','Manteaux',449,'public_listing','https://www.marwa.com/e-shop/vetements/manteaux/m947h27-manteau.html','approved_for_import'),
 (v_marwa,'marwa:manteau-ceinture-details-fourrure','Manteau ceinturé à détails en fourrure','Manteaux',399,'public_listing','https://www.marwa.com/e-shop/vetements/manteaux/m944h27-manteau.html','approved_for_import')
 ON CONFLICT(import_store_id,external_key) DO UPDATE SET product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
 END IF;
IF v_king IS NOT NULL THEN
 INSERT INTO public.catalog_import_products(import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
 VALUES (v_king,'king:hitster-100-francais','HITSTER 100% CHANSON FRANÇAISE - JUMBO','Jeux de société',480,'public_listing','https://king-jouet.ma/categories/categorie/jeux-de-societe/hitster-100-chanson-francaise-jumbo/','approved_for_import'),
 (v_king,'king:smile-life','SMILE LIFE - BLACKROCK','Jeux de société',460,'public_listing','https://king-jouet.ma/categories/categorie/jeux-de-societe/smile-life-blackrock-2/','approved_for_import'),
 (v_king,'king:panic-cafard','PANIC CAFARD - RAVENSBURGER','Jeux de société',399,'public_listing','https://king-jouet.ma/categories/categorie/jeux-de-societe/panic-cafard-ravensburger/','approved_for_import'),
 (v_king,'king:magic-show','TOURS DE MAGIE 350 TOURS - SUPERSTAR','Jeux de société',440,'public_listing','https://king-jouet.ma/categories/categorie/jeux-de-societe/magic-show-300-tours-sst/','approved_for_import'),
 (v_king,'king:docteur-maboul','DOCTEUR MABOUL - HASBRO','Jeux de société',449,'public_listing','https://king-jouet.ma/categories/categorie/jeux-de-societe/docteur-maboul/','approved_for_import')
 ON CONFLICT(import_store_id,external_key) DO UPDATE SET product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
 END IF;
IF v_yozi IS NOT NULL THEN
 INSERT INTO public.catalog_import_products(import_store_id,external_key,product_name,category,observed_price_mad,price_source_status,source_url,approval_status)
 VALUES (v_yozi,'yozi:rustic-chips','RUSTIC CHIPS 500g MCCAIN','Surgelés',19,'public_listing','https://yozimarket.com/accueil/1445-rustic-chips-500g-mccain-.html','approved_for_import'),
 (v_yozi,'yozi:golden-long','FRITES GOLDEN LONG 750g MCCAIN','Surgelés',22,'public_listing','https://yozimarket.com/accueil/1444-mccain-golden-long-750g.html','approved_for_import'),
 (v_yozi,'yozi:potato-wedges','POTATO WEDGES ORIGINAL MCCAIN 2.5Kg','Surgelés',55,'public_listing','https://yozimarket.com/accueil/1443-potato-wedges-original-mccain-25kg.html','approved_for_import'),
 (v_yozi,'yozi:steakhouse-fries','FRITES STEAKHOUSE 2.5Kg MCCAIN','Surgelés',55,'public_listing','https://yozimarket.com/promotions/1442-frites-steakhouse-25kg-mccain-.html','approved_for_import')
 ON CONFLICT(import_store_id,external_key) DO UPDATE SET product_name=EXCLUDED.product_name,category=EXCLUDED.category,observed_price_mad=EXCLUDED.observed_price_mad,price_source_status=EXCLUDED.price_source_status,source_url=EXCLUDED.source_url,approval_status=EXCLUDED.approval_status;
 END IF;
END $$;