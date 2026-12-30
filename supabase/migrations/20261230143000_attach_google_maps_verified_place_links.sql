
-- Attach exact Google Maps place links to branch rows where a Google business listing matched the official brand/address.
-- These remain address-only until exact coordinates are independently verified.
update public.catalog_import_branches
set maps_url='https://www.google.com/maps/search/?api=1&query=Yoka%20Sushi%20El%20Menzeh%20Galerie%20Indigo%20Rabat%20Morocco&query_place_id=ChIJ6y1dJwARpw0R6N8loI_uqnk',
    maps_url_type='search_query',
    source_url='https://commander.yokasushi.com/restaurant/yokasushimenzeh?chain=6',
    source_type='official_brand_site',
    location_status='address_only',
    notes=concat_ws(E'\n',nullif(notes,''),'Google Maps place listing matched to the brand official ordering page for Yoka Sushi Menzeh. No exact coordinates persisted; excluded from distance calculations.')
where id='6e6c2d80-94e2-4773-b20e-b19916886511';

update public.catalog_import_branches
set maps_url='https://www.google.com/maps/search/?api=1&query=Pizza%20Hut%20El%20Menzeh%20Residence%20Green%20Land%20Temara%20Morocco&query_place_id=ChIJmbbQGQARpw0RgOM2-Ej4RTs',
    maps_url_type='search_query',
    source_url='https://pizzahut.ma/en/store-locations',
    source_type='official_brand_site',
    location_status='address_only',
    notes=concat_ws(E'\n',nullif(notes,''),'Google Maps business listing matched to Pizza Hut Morocco official store locator: El Menzeh (Temara), Teamara El Menzeh Green Land. No exact coordinates persisted; excluded from distance calculations.')
where id='3440c16a-e500-45db-a53c-aa2fd1ca9ebf';

update public.catalog_import_branches
set maps_url='https://www.google.com/maps/search/?api=1&query=Latium%2016%20Avenue%20Annakhil%20Hay%20Riad%20Rabat%20Morocco',
    maps_url_type='search_query',
    source_url='https://www.latium.ma/',
    source_type='official_brand_site',
    location_status='address_only',
    notes=concat_ws(E'\n',nullif(notes,''),'Google Maps business listing matched to Latium on Avenue Annakhil, Hay Riad. Address-only; no exact coordinates persisted.')
where id='a2bcfa26-93e2-48e5-aa08-8758a537a9b5';

update public.catalog_import_branches
set maps_url='https://www.google.com/maps/search/?api=1&query=Marjane%20Market%20Hay%20Riad%20Abderrahim%20Bouabid%20Rabat%20Morocco&query_place_id=ChIJcx7bqSprpw0RRnZKajxNphE',
    maps_url_type='search_query',
    source_url='https://www.marjane.ma/',
    source_type='google_business_listing',
    location_status='address_only',
    notes=concat_ws(E'\n',nullif(notes,''),'Google Maps business listing matched to Marjane Market Hay Riad, Secteur 15. Address-only; no exact coordinates persisted.')
where id='efa7ff5f-b698-4454-aa35-c357f2985ce5';

update public.catalog_import_branches
set maps_url='https://www.google.com/maps/search/?api=1&query=Carrefour%20Market%20Riad%201%20Avenue%20Annakhil%20Rabat%20Morocco&query_place_id=ChIJ2wYHRNVspw0Rz8OMAlo053E',
    maps_url_type='search_query',
    source_url='https://carrefour.ma/nos-magasins',
    source_type='official_brand_site',
    location_status='address_only',
    notes=concat_ws(E'\n',nullif(notes,''),'Google Maps business listing matched to Carrefour Market inside Centre Commercial Riad 1, Avenue Annakhil. Address-only; no exact coordinates persisted.')
where id='f4bff965-00a4-442f-b1eb-bda533f425d0';

update public.catalog_import_branches
set maps_url='https://www.google.com/maps/search/?api=1&query=KFC%20Agdal%20Avenue%20Fal%20Ould%20Oumeir%20Rabat%20Morocco&query_place_id=ChIJHbnwOpBspw0R6HjAz-jA_YM',
    maps_url_type='search_query',
    source_url='https://www.google.com/maps/search/?api=1&query=KFC+Rabat+Morocco',
    source_type='google_business_listing',
    location_status='address_only',
    notes=concat_ws(E'\n',nullif(notes,''),'Google Maps business listing matched to KFC Agdal on Avenue Fal Ould Oumeir. Address-only; no exact coordinates persisted.')
where id='a2341c55-c511-4c1f-8cc1-e0d15789c70d';

update public.catalog_import_branches
set maps_url='https://www.google.com/maps/search/?api=1&query=KFC%20Arribat%20Center%20Rabat%20Morocco&query_place_id=ChIJn-r81o1tpw0Rt6t1Rn_b5bM',
    maps_url_type='search_query',
    source_url='https://www.google.com/maps/search/?api=1&query=KFC+Rabat+Morocco',
    source_type='google_business_listing',
    location_status='address_only',
    notes=concat_ws(E'\n',nullif(notes,''),'Google Maps business listing matched to KFC Arribat Center. Address-only; no exact coordinates persisted.')
where id='7f4b1446-3b83-40cf-86ec-f1edb9f54b73';

update public.catalog_import_branches
set maps_url='https://www.google.com/maps/search/?api=1&query=Burger%20King%20Agdal%20Ryad%20Avenue%20Ibn%20Sina%20Rabat%20Morocco&query_place_id=ChIJ5wFZxUdtpw0RNT4Whwq67e4',
    maps_url_type='search_query',
    source_url='https://choufmenu.com/restaurants/burger-king-rabat/',
    source_type='google_business_listing',
    location_status='address_only',
    notes=concat_ws(E'\n',nullif(notes,''),'Google Maps business listing matched to Burger King Agdal Ryad, Avenue Ibn Sina. Address-only; no exact coordinates persisted.')
where id='f54fc362-1e6d-4577-9a85-def57414d6ce';
