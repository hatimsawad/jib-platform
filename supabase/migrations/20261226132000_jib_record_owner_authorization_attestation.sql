-- Record the project owner's explicit authorization attestation for this TEST import batch.
-- Coverage remains unverified until each physical branch has a verified address, coordinates, hours and evidence file.
update public.catalog_import_stores
set approval_status='approved_for_import',
    partnership_status='authorized',
    evidence=concat_ws(E'\n',nullif(trim(coalesce(evidence,'')),''),'Owner attestation dated 2026-12-26: project owner confirms all listed brands/branches have received authorization. This is an owner statement, not a merchant document. Branch location, weekly hours and per-branch evidence remain unverified; do not publish or enable ordering until those fields are verified.')
where batch_id='472c0420-8074-4a13-ab0f-b13d77962e53';
