# JIB B1 — Remote migration recovery report

Checked against linked JIB Supabase project `eqktaqqkyubsiikelagl` and GitHub branch `recovery/b1-restore-remote-migrations`.

## Recovery result

- Remote migration versions: **79**.
- SQL migration files on the recovery branch: **88**.
- Remote versions without a same-version local SQL file after recovery: **0**.
- Same-version filename mismatch retained for review: **1** — remote `20261206135847_publish_all_authorized_catalog_and_branch_directory`; tracked filename has the `_reapply` suffix.
- Local-only migration files retained and not replayed: **9**.
- Recovered SQL was copied from `supabase_migrations.schema_migrations.statements`; no migration was applied to the live database and no migration history was repaired.
- Byte-for-byte content verification passed for **all 30 recovered migration files** against the corresponding database-stored `statements` arrays.

## Review of the nine local-only files

| Local-only file | Live evidence / review | Decision |
|---|---|---|
| `20261204180000_branch_hours_management.sql` | Branch-hours columns exist; remote history includes `20261206134918_restrict_branch_detail_access_and_secure_hours_updates` and later migrations referring to the same fields. | Do not replay; treat as superseded/unmatched history. |
| `20261206143000_convert_customer_branch_view_to_invoker.sql` | Remote history already contains two versions: `20261206135503` and `20261206135510`. | Do not replay; duplicate view migration. |
| `20261206152000_align_el_menzeh_p4014_branch_listings.sql` | Live Marjane Market and PAUL records contain the P4014 area and supplied Maps URL, but no remote migration statement contains that URL. Live partnership status is `authorized`, whereas this file would set it to `unverified`. | Do not apply or rewrite history; provenance of the live data change remains unresolved. |
| `20261208235900_require_customer_gps_for_catalog_orders.sql` | Live schema has customer coordinates, a coordinate-pair constraint, and the GPS-required seven-argument RPC. Remote history has the equivalent feature at `20261209105515`. | Do not replay; superseded/duplicate variant. |
| `20261209090000_create_catalog_regions.sql` | `public.catalog_regions` does not exist and no remote migration records this version. | Not applied; keep out of recovered history. |
| `20261209120000_enforce_catalog_region_availability.sql` | Depends on `catalog_regions`, which does not exist in the live schema. | Not applied; do not replay. |
| `20261209170000_keep_catalog_visible_when_region_closed.sql` | No remote migration record; live customer catalog view does not match this file's definition. | Not applied; retain for review only. |
| `20261209190000_create_catalog_order_with_location.sql` | Duplicates the live GPS-required catalog-order feature recorded remotely at `20261209105515`. | Do not replay. |
| `20261209200000_expose_approved_branch_coordinates.sql` | Duplicates the remote `20261209110054` view migration and exposes address/coordinates; the separate A2 security PR addresses this exposure. | Do not replay. |

## Remaining migration-history notes

1. The `20261206135847` filename suffix mismatch is retained rather than renamed in this recovery PR.
2. The three catalog-region files have timestamps later than the current remote history, but they are not applied migrations. Their timestamp order does not justify adding them to remote history.
3. The old five-argument catalog-order RPC remains a separate security issue handled by draft PR #11; this recovery PR does not change its grants.
4. The live `customer_store_branches` view currently exposes address and coordinates. Draft PR #10 contains the proposed security correction; it has not been applied.
5. Draft PRs #9–#11 and this recovery PR remain unmerged. No production deployment, schema DDL, migration repair, or live data write was performed.

## Verification limits

- Recovery verification confirms all 79 remote version identifiers now have matching SQL filenames on this branch.
- Exact byte-for-byte content was checked for the original core migration and both latest remote migrations; all three matched the database-stored statements.
- The SQL files were not replayed against a disposable database in this task. A clean bootstrap test and full-file content verification remain required before merge or any database migration action.
