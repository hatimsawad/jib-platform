-- Consolidate customer/admin catalog SELECT policies and remove the duplicate product index.
DROP POLICY IF EXISTS catalog_import_products_admin_select ON public.catalog_import_products;
DROP POLICY IF EXISTS catalog_import_products_customer_catalog_read ON public.catalog_import_products;
CREATE POLICY catalog_import_products_anon_read
ON public.catalog_import_products
FOR SELECT TO anon
USING (
  approval_status = 'approved_for_import'
  AND EXISTS (
    SELECT 1 FROM public.catalog_import_stores s
    WHERE s.id = catalog_import_products.import_store_id
      AND s.approval_status = 'approved_for_import'
      AND s.partnership_status = 'authorized'
  )
);
CREATE POLICY catalog_import_products_authenticated_read
ON public.catalog_import_products
FOR SELECT TO authenticated
USING (
  (SELECT private.is_admin())
  OR (
    approval_status = 'approved_for_import'
    AND EXISTS (
      SELECT 1 FROM public.catalog_import_stores s
      WHERE s.id = catalog_import_products.import_store_id
        AND s.approval_status = 'approved_for_import'
        AND s.partnership_status = 'authorized'
    )
  )
);

DROP POLICY IF EXISTS catalog_import_stores_admin_select ON public.catalog_import_stores;
DROP POLICY IF EXISTS catalog_import_stores_customer_catalog_read ON public.catalog_import_stores;
CREATE POLICY catalog_import_stores_anon_read
ON public.catalog_import_stores
FOR SELECT TO anon
USING (
  approval_status = 'approved_for_import'
  AND partnership_status = 'authorized'
);
CREATE POLICY catalog_import_stores_authenticated_read
ON public.catalog_import_stores
FOR SELECT TO authenticated
USING (
  (SELECT private.is_admin())
  OR (
    approval_status = 'approved_for_import'
    AND partnership_status = 'authorized'
  )
);

-- catalog_import_products_store_idx is the duplicate's equivalent and has higher observed use.
DROP INDEX IF EXISTS public.catalog_import_products_import_store_id_idx;
