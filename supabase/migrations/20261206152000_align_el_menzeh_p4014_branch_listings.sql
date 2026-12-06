-- Align the two owner-identified El Menzeh branches with the exact P4014 location shown in the supplied Google Maps screenshot.
-- Directory visibility is separate from commercial partnership and operational pickup approval.
UPDATE public.catalog_import_stores
SET area = 'P4014, Quiada, Centre Commune El Menzeh, Rabat',
    source_url = 'https://maps.app.goo.gl/iQ8mcytCRKGKVocS6',
    evidence = CASE
      WHEN position('Owner-supplied Google Maps link and screenshot (2026-12-06)' in coalesce(evidence,'')) > 0 THEN evidence
      ELSE concat_ws(E'\n', evidence,
        'Owner-supplied Google Maps link and screenshot (2026-12-06) show this Marjane Market pin beside PAUL on road P4014. Exact coordinates are not asserted from the screenshot. Public directory inclusion only; merchant agreement and operational pickup remain unverified.')
    END,
    partnership_status = 'unverified',
    approval_status = 'approved_for_import'
WHERE external_key = 'branch:marjane-market-el-menzeh'
  AND store_name = 'Marjane Market - El Menzeh';

UPDATE public.catalog_import_stores
SET area = 'P4014, Quiada, Centre Commune El Menzeh, Rabat',
    source_url = 'https://maps.app.goo.gl/iQ8mcytCRKGKVocS6',
    evidence = CASE
      WHEN position('Owner-supplied Google Maps link and screenshot (2026-12-06)' in coalesce(evidence,'')) > 0 THEN evidence
      ELSE concat_ws(E'\n', evidence,
        'Official PAUL Maroc store locator confirms PAUL Al Menzeh at Quiada, Centre Commune El Menzeh. Owner-supplied Google Maps link and screenshot (2026-12-06) show the PAUL pin beside Marjane Market on road P4014. Exact coordinates are not asserted from the screenshot. Public directory inclusion only; merchant agreement and operational pickup remain unverified.')
    END,
    partnership_status = 'unverified',
    approval_status = 'approved_for_import'
WHERE external_key = 'branch:paul-el-menzeh'
  AND store_name = 'PAUL - El Menzeh';

-- Hide an empty duplicate brand-only placeholder; the branch remains listed and
-- currently resolves to the Marjane Hyper reference catalog until a dedicated
-- Marjane Market product list is added and approved.
UPDATE public.catalog_import_stores
SET approval_status = 'pending'
WHERE external_key = 'marjane-market'
  AND store_name = 'Marjane Market El Menzeh'
  AND NOT EXISTS (
    SELECT 1 FROM public.catalog_import_products p
    WHERE p.import_store_id = catalog_import_stores.id
      AND p.approval_status = 'approved_for_import'
  );
