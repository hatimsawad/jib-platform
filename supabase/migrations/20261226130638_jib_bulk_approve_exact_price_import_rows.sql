-- Bulk approve exact-price rows for TEST import only; preserve the two ranged products as pending.
update public.catalog_import_products p
set approval_status='approved_for_import'
from public.catalog_import_stores s
where s.id=p.import_store_id
  and s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53'
  and p.price_kind='exact'
  and p.observed_price_mad is not null
  and p.jib_price_mad is not null
  and p.jib_price_mad>=p.observed_price_mad
  and abs(p.jib_price_mad-p.observed_price_mad-p.jib_addon_mad)<=0.011;
