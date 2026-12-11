# JIB database migration history reconciliation

Last checked against the linked JIB Supabase project: 2026-12-10 UTC.

## Current reconciled status — B1 recovery branch

- Remote Supabase migration history: **79 versions**.
- SQL migration files on `recovery/b1-restore-remote-migrations`: **88 files**.
- All **79/79** remote versions now have a same-version SQL file on the recovery branch.
- One filename-only mismatch remains: `20261206135847` has `_reapply` in the tracked filename but not in the remote migration name.
- **9 local-only files** remain unchanged and un-replayed; their review is in `docs/B1_REMOTE_MIGRATION_RECOVERY.md`.
- All **30 remote-only SQL files** were restored from `supabase_migrations.schema_migrations.statements`. Byte-for-byte content verification passed for all **30/30** recovered migration files against the corresponding database-stored `statements` arrays.
- No migrations were applied, no migration history repaired, and no live database data or schema was changed. The recovery PR is draft and requires a clean bootstrap test and full-file verification before merge.

## Historical snapshot from 2026-12-08 — superseded by the current status above

- Remote Supabase migration history: **73 versions**.
- Tracked SQL migration files in this branch: **48 files**.
- Same-version/same-name matches: **44**.
- One same-version filename-name mismatch: `20261206135847` is named `publish_all_authorized_catalog_and_branch_directory_reapply` locally while the remote name omits `_reapply`.
- Three tracked local files have no same-version remote history entry.
- Twenty-eight remote migration versions have no same-version SQL file in this branch.

The latest matched operational migrations now include `20261208112002_admin_verify_catalog_import_image_rights`, `20261208112141_enforce_shift_scoped_courier_location`, and `20261208113055_jib_manager_audit_log`; all three remote versions are tracked under their exact recorded filenames. The customer delivery-fee migration remains `20261207204314_approved_customer_distance_delivery_fees`.

## Critical operating rule

Do **not** run `supabase db push`, migration repair, or a destructive reset until the remote-only SQL has been recovered and the local/remote schema diff is reviewed. Applying a tracked file under a different version can duplicate DDL or make a clean deployment unreproducible. The live schema is authoritative for runtime checks; the repository still needs historical migration reconciliation.

## Remote migration versions without a same-version tracked SQL file

| Remote version | Remote migration name |
|---|---|
| 20261203103927 | jib_core_schema_v1 |
| 20261203104056 | jib_auth_bootstrap_and_api_grants |
| 20261204162017 | update_courier_compensation_tiers |
| 20261204164844 | create_catalog_import_staging_v1 |
| 20261204165644 | revoke_anon_catalog_import_access |
| 20261205102523 | fix_invalid_product_option_validation |
| 20261205102635 | admin_product_option_management_policies |
| 20261206114405 | customer_catalog_brands_only |
| 20261206115148 | owner_managed_catalog_orders |
| 20261206115414 | index_owner_catalog_order_foreign_keys |
| 20261206115933 | manual_courier_dispatch_and_90_day_location_retention |
| 20261206120312 | use_existing_scheduled_location_retention |
| 20261206120812 | automatic_courier_dispatch_and_route_ordering |
| 20261206120931 | dispatch_orders_automatically_on_merchant_acceptance |
| 20261206120955 | stage_auto_dispatch_until_client_release |
| 20261206135503 | convert_customer_branch_view_to_invoker |
| 20261206135510 | convert_customer_branch_view_to_invoker |
| 20261207131433 | archive_unverified_competitor_product_images |
| 20261207131510 | revoke_unverified_import_image_rights |
| 20261207131630 | secure_customer_product_image_rights_view |
| 20261207131727 | require_catalog_image_rights_evidence |
| 20261207131947 | secure_customer_catalog_evidence_view |
| 20261207132437 | guard_product_image_rights_verification |
| 20261207132641 | grant_product_image_rights_manager_columns |
| 20261207132753 | use_private_safe_customer_catalog_functions |
| 20261207132839 | index_product_image_rights_verifiers |
| 20261207133054 | restrict_private_helper_function_execution |
| 20261207141628 | split_public_catalog_rls_policies |

## Tracked files without a same-version remote migration

| Tracked file | Reconciliation status |
|---|---|
| `20261204180000_branch_hours_management.sql` | Branch-hours columns/functions exist in the live schema, but this version is not recorded remotely. Recover its original application path before any migration repair. |
| `20261206143000_convert_customer_branch_view_to_invoker.sql` | Remote history contains two versions of this migration (20261206135503 and 20261206135510). The tracked file does not match either version; do not guess or duplicate it. |
| `20261206152000_align_el_menzeh_p4014_branch_listings.sql` | No same-version remote history entry. Verify whether it was applied manually or remains unapplied before treating it as part of a clean database bootstrap. |

## Filename-only mismatch

| Remote version/name | Tracked filename |
|---|---|
| `20261206135847_publish_all_authorized_catalog_and_branch_directory` | `20261206135847_publish_all_authorized_catalog_and_branch_directory_reapply.sql` |

The SQL version matches, but the filename suffix differs. This is a naming cleanup only; do not reapply the migration.

## Applied and version-matched operational migrations

The following later migrations are tracked in this branch with their matching remote versions:

- `20261205112010_server_side_order_idempotency`
- `20261205112018_fix_order_idempotency_rpc_grants`
- `20261205113336_align_courier_compensation_distance_bands`
- `20261205113532_prevent_courier_disconnect_with_active_order`
- `20261205171816_jib_native_location_idempotency_and_default_privileges`
- `20261205172746_jib_clamp_future_courier_location_timestamps`
- `20261206125212_restore_auto_dispatch_and_catalog_safety`
- `20261206125308_consolidate_catalog_read_policies_and_drop_duplicate_index`
- `20261206134238_grant_anon_column_read_for_catalog_views`
- `20261206134918_restrict_branch_detail_access_and_secure_hours_updates`
- `20261206135751_publish_all_authorized_catalog_and_branch_directory`
- `20261206135847_publish_all_authorized_catalog_and_branch_directory` (filename suffix note above)
- `20261206145631_publish_rabat_route_zaers_el_menzeh_catalog`
- `20261206145840_deduplicate_paul_route_zaers_branch`
- `20261206150033_add_hay_riad_marjane_market_and_lemacaron_catalog`
- `20261206150156_add_nespresso_official_morocco_catalog`
- `20261206150539_add_marjane_hay_riad_retail_tenants_and_products`
- `20261206151121_publish_approved_catalog_product_images`
- `20261206220842_mask_unpublished_catalog_prices`
- `20261206221224_secure_catalog_price_columns`
- `20261206221419_move_catalog_price_helper_private`
- `20261206225259_grant_order_detail_read_columns`
- `20261206230433_track_approved_couriers_while_authenticated`
- `20261207155744_admin_verify_product_image_rights_rpc`
- `20261207160407_harden_image_rights_verification_rpc`
- `20261207204314_approved_customer_distance_delivery_fees`
- `20261208112002_admin_verify_catalog_import_image_rights`
- `20261208112141_enforce_shift_scoped_courier_location`
- `20261208113055_jib_manager_audit_log`

## Approved customer delivery pricing — applied 2026-12-07

The user approved customer-facing fees in the 2026-12-06 JIB publication review:

| Straight-line distance from branch to customer | Customer fee |
|---|---:|
| Up to and including 5 km | 12 MAD |
| Above 5 km through 13 km | 22 MAD |
| Above 13 km through 20 km | 30 MAD |
| Above 20 km | 50 MAD |

Courier compensation remains separate and unchanged: 10 MAD through 5 km, 20 MAD above 5 through 13 km, and 25 MAD above 13 km.

Migration `20261207204314_approved_customer_distance_delivery_fees.sql` adds the private customer-fee function, a server-side `get_delivery_quote` RPC, and updates `create_order` to recompute and validate the quoted customer fee. It retains Haversine straight-line distance and does not alter existing orders. The matching Preview is READY and the live `delivery_fee_enabled` switch is currently **enabled**; the legacy fixed-fee column is no longer the pricing authority. Live state check on 2026-12-08 confirmed the McDonald's El Menzeh branch is approved, administratively open, and open according to its current schedule.

## Catalog image-rights migrations

The 2026-12-07 image-rights migrations archived or masked imported images that lacked adequate rights evidence, and added manager-only verification. This is intentional: imported competitor image URLs are not automatically reusable just because the product appears in a public delivery listing. Do not mark images as licensed without actual merchant/brand authorization evidence.

## 2026-12-08 — current live additions

Two additive migrations were applied through the linked JIB project and are recorded remotely:

- `20261208112002_admin_verify_catalog_import_image_rights`: SECURITY INVOKER, fixed empty search path, manager guard, HTTPS permission evidence requirement, verifier/timestamp recording, and authenticated-only EXECUTE. This operates on `catalog_import_products`; it does not grant image reuse by itself. The manager must have actual written permission evidence before using it.
- `20261208112141_enforce_shift_scoped_courier_location`: `courier_heartbeat` and native `courier_ingest_location` now require an approved courier with `is_online = true`. Off-shift samples are rejected with `COURIER_NOT_ONLINE`. Browser and native client trackers are also gated by active-shift state.

A full `supabase/tests/jib_v2_security.test.sql` execution completed on 2026-12-08 and rolled back its test transaction successfully, including a manager-simulated change captured by the audit trigger and then rolled back. Migration history now contains 73 remote versions and 48 tracked SQL files: 44 exact same-version/name matches, one filename-only mismatch, three local-only files, and 28 remote-only versions. The mismatch and local/remote-only items remain unresolved; all three migrations added on 2026-12-08 are exact matches.

The operational delivery switch is enabled. Current database snapshot: McDonald's El Menzeh approved/open, 179 approved/available products; 0 orders and 0 approved couriers. The private audit table has 0 retained events after the rollback-only test, as expected. No fake order or courier was created.

## Safe next step

Recover original SQL for the 28 remote-only versions, compare each with the live schema, and reconcile the three local-only files in a dedicated reviewed change. Until then, keep applying only additive, explicitly reviewed migrations through the linked JIB Supabase project. Do not reset, repair, or bulk-push migration history.
