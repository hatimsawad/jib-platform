# JIB database migration history reconciliation

Checked against the linked JIB Supabase project on 2026-12-06. Two additive, version-matched migrations were applied after transactional dry-runs.

## Why this matters

The remote migration history and the SQL files tracked in this repository are not yet a one-to-one match. Do not run `supabase db push`, migration repair, or a destructive reset until the original SQL for the remote-only versions is recovered and the local/remote schema diff is reviewed. Applying a tracked file under a different version can cause duplicate DDL or an unreproducible deployment.

## Remote migration versions without a same-version tracked SQL file

| Remote version | Remote migration name | Repository status |
|---|---|---|
| 20261203103927 | jib_core_schema_v1 | SQL file not found on the checked branches |
| 20261203104056 | jib_auth_bootstrap_and_api_grants | SQL file not found on the checked branches |
| 20261204162017 | update_courier_compensation_tiers | SQL file not found on the checked branches |
| 20261204164844 | create_catalog_import_staging_v1 | SQL file not found on the checked branches |
| 20261204165644 | revoke_anon_catalog_import_access | SQL file not found on the checked branches |
| 20261205102523 | fix_invalid_product_option_validation | SQL file not found on the checked branches |
| 20261205102635 | admin_product_option_management_policies | SQL file not found on the checked branches |

## Tracked files whose version does not match the remote version

| Tracked file | Matching remote version/name |
|---|---|
| `20261205110000_product_customizations_and_order_snapshots.sql` | `20261205102457_product_customizations_and_order_snapshots` |
| `20261205120000_customer_order_live_tracking.sql` | `20261205102556_customer_order_live_tracking` |
| `20261205130000_tighten_option_policies_and_live_location_access.sql` | `20261205102738_tighten_option_policies_and_live_location_access` |
| `20261205140000_seed_inactive_mcdonalds_modifier_drafts.sql` | `20261205102911_seed_inactive_mcdonalds_modifier_drafts` |

The tracked `20261204180000_branch_hours_management.sql` file is not present as a same-version remote migration, although the corresponding branch-hours columns/function are present in the live schema. Its original application path needs to be established before migration history is repaired.

## Tracked migrations applied to the linked project

These migrations were applied to the linked project and committed with matching versioned files in this branch:

- `20261205112010_server_side_order_idempotency`
- `20261205112018_fix_order_idempotency_rpc_grants`
- `20261205113336_align_courier_compensation_distance_bands`
- `20261205113532_prevent_courier_disconnect_with_active_order`
- `20261205171816_jib_native_location_idempotency_and_default_privileges`
- `20261205172746_jib_clamp_future_courier_location_timestamps`

## New migrations applied on 2026-12-06

| Remote version | Remote migration name | Repository file |
|---|---|---|
| 20261206125212 | restore_auto_dispatch_and_catalog_safety | `20261206125212_restore_auto_dispatch_and_catalog_safety.sql` |
| 20261206125308 | consolidate_catalog_read_policies_and_drop_duplicate_index | `20261206125308_consolidate_catalog_read_policies_and_drop_duplicate_index.sql` |

The first migration reclassified all 676 URL-sourced imported prices as `public_listing`, revoked the legacy catalog checkout/status RPCs, restored the accepted-order dispatch trigger, and added retry on courier reconnection or recovery from a stale GPS heartbeat. It also enforces same-city courier selection. The second migration consolidated the public catalog SELECT policies and removed one duplicate product index. Both migrations were first executed inside a transaction and rolled back for syntax/schema validation, then applied using the Supabase migration workflow. No orders or courier profiles were created.

| 20261206134238 | grant_anon_column_read_for_catalog_views | `20261206134238_grant_anon_column_read_for_catalog_views.sql` |

This migration grants anon only the columns required by the two public browse-only catalog views and their RLS predicates. It does not grant table-wide SELECT; the existing anon RLS policies continue to limit visible rows to approved and authorized listings. The migration was validated in a rolled-back transaction before application. A post-application anon-role read of the views returned catalog records successfully.

| 20261206134918 | restrict_branch_detail_access_and_secure_hours_updates | `20261206134918_restrict_branch_detail_access_and_secure_hours_updates.sql` |

This migration creates a safe customer branch view without street addresses or coordinates, removes anonymous direct access to branch rows, restricts authenticated branch reads to admins/store members/assigned couriers, and adds an admin-guarded hours-update RPC. It was validated in a rolled-back transaction before application and then verified with anon and non-admin authenticated roles.

| 20261206135503 | convert_customer_branch_view_to_invoker | `20261206135503_convert_customer_branch_view_to_invoker.sql` |
| 20261206135510 | convert_customer_branch_view_to_invoker | `20261206135510_convert_customer_branch_view_to_invoker.sql` |

This migration converts the customer branch projection to SECURITY INVOKER, grants anon only the public branch columns, separates anon and authenticated branch-read policies, and revokes authenticated access to the public projection so the app must use its sessionless public client. The customer branch view remains address/coordinate-free.

## Safe next step

Recover the missing SQL from the original change records or a trusted backup, compare it with the live schema, then reconcile migration filenames/history in a dedicated reviewed change. No automatic migration repair was performed during this audit.


| 20261206135751 | publish_all_authorized_catalog_and_branch_directory | `20261206135751_publish_all_authorized_catalog_and_branch_directory.sql` |
| 20261206135847 | publish_all_authorized_catalog_and_branch_directory | `20261206135847_publish_all_authorized_catalog_and_branch_directory_reapply.sql` |

These idempotent view/grant migrations expose all already-authorized import records through the public browse directory: 236 brand listings and 55 branch listings. They retain `approved_for_import` and `authorized` gates and do not promote candidate branch listings into operational `store_branches`. Public branch listings omit street addresses and coordinates. The customer can browse the 676 imported products; none are made orderable by these migrations.


## Follow-up migration applied on 2026-12-06

| Remote version | Remote migration name | Repository file |
|---|---|---|
| 20261206220842 | mask_unpublished_catalog_prices | `20261206220842_mask_unpublished_catalog_prices.sql` |

This additive view-only migration keeps `customer_catalog_products` as `SECURITY INVOKER` and returns `observed_price_mad` and `jib_price_mad` only when the source status is `public_listing` or `merchant_confirmed`. An anonymous-role dry-run confirmed 823 visible products and zero exposed prices for `not_public` records.

## Pending, not applied

The unapproved distance-pricing proposal is archived at `docs/drafts/customer_delivery_distance_pricing.sql`, outside the migration queue. It proposes customer delivery-fee tiers of 12/22/30/50 MAD by straight-line distance and changes the server order-pricing function. The approved operating model currently uses an explicit manager-configured fixed customer delivery fee; the live setting remains disabled at 0.00 MAD. Do not move this draft into `supabase/migrations` or apply it until the user explicitly approves a customer-fee policy.


| 20261206221224 | secure_catalog_price_columns | `20261206221224_secure_catalog_price_columns.sql` |

This follow-up closes direct base-table access to unpublished prices: anonymous users cannot SELECT either raw price column, and authenticated direct reads of `catalog_import_products` are admin-only. The public `customer_catalog_products` view remains `SECURITY INVOKER` and obtains only approved/public or merchant-confirmed price values through a narrowly scoped security-definer function. Verified with role-switched SQL: 823 public-view rows, zero `not_public` price leaks, anon raw-price column access false, and non-admin authenticated base-table rows zero.


| 20261206221419 | move_catalog_price_helper_private | `20261206221419_move_catalog_price_helper_private.sql` |

The price helper now lives in the unexposed `private` schema, not the public PostgREST API. The public view still returns sanitized prices, and the public SECURITY DEFINER RPC was dropped. The Supabase advisor no longer reports an anonymous-executable SECURITY DEFINER function for this helper.


| 20261206225259 | grant_order_detail_read_columns | `20261206225259_grant_order_detail_read_columns.sql` |

This migration grants authenticated users SELECT only on the order-item customization snapshot fields, courier route sequence, and courier current GPS columns. Existing row-level policies still restrict order items/orders to participants and courier profiles to the courier themself or JIB admins. The manager order query no longer requests customer latitude/longitude directly; those private coordinates remain ungranted to authenticated clients.


| 20261206230433 | track_approved_couriers_while_authenticated | `20261206230433_track_approved_couriers_while_authenticated.sql` |

Location tracking now runs for an approved courier throughout the authenticated session, regardless of the separate `is_online` dispatch flag. Only online couriers are eligible for automatic order assignment. Logout still calls `courier_set_online(false)`, clears current coordinates, and stops the native tracking service; historical location events remain subject to the 90-day retention job.

The manager's GPS freshness indicator is based on the last authenticated location update, independently of dispatch availability. An offline-but-logged-in courier can therefore show a fresh GPS location while remaining ineligible for new assignments.
