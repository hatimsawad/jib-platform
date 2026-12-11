# JIB M1 — Migration reconciliation matrix (2026-12-11)

Branch: `release/jib-pilot`  
Local runtime: Supabase CLI `3.6.0`, Native runtime, ephemeral GitHub Actions runner.  
Test workflow: https://github.com/hatimsawad/jib-platform/actions/runs/48887423779

## Summary

- Branch migration files: **92**
- Production migration history (read-only): **79**
- Local migration history after `supabase db reset`: **92**
- Branch versions absent from Production: **13**
- Production versions absent from branch: **0**
- Local reset: **success**; `Finished supabase db reset on branch release/jib-pilot.`
- Local migration list: **92** versions recorded.
- No SQL or migration was executed against Production.

## Full three-column local matrix

| Version | In local DB after reset | In branch |
|---|---|---|
| `20261203103927` | نعم | نعم |
| `20261203104056` | نعم | نعم |
| `20261203114225` | نعم | نعم |
| `20261203114229` | نعم | نعم |
| `20261203114233` | نعم | نعم |
| `20261203114307` | نعم | نعم |
| `20261203114358` | نعم | نعم |
| `20261203144406` | نعم | نعم |
| `20261203152451` | نعم | نعم |
| `20261203153129` | نعم | نعم |
| `20261203180342` | نعم | نعم |
| `20261204162017` | نعم | نعم |
| `20261204164844` | نعم | نعم |
| `20261204165644` | نعم | نعم |
| `20261204180000` | نعم | نعم |
| `20261205102457` | نعم | نعم |
| `20261205102523` | نعم | نعم |
| `20261205102556` | نعم | نعم |
| `20261205102635` | نعم | نعم |
| `20261205102738` | نعم | نعم |
| `20261205102911` | نعم | نعم |
| `20261205112010` | نعم | نعم |
| `20261205112018` | نعم | نعم |
| `20261205113336` | نعم | نعم |
| `20261205113532` | نعم | نعم |
| `20261205171816` | نعم | نعم |
| `20261205172746` | نعم | نعم |
| `20261206090547` | نعم | نعم |
| `20261206112850` | نعم | نعم |
| `20261206114405` | نعم | نعم |
| `20261206115148` | نعم | نعم |
| `20261206115414` | نعم | نعم |
| `20261206115933` | نعم | نعم |
| `20261206120312` | نعم | نعم |
| `20261206120812` | نعم | نعم |
| `20261206120931` | نعم | نعم |
| `20261206120955` | نعم | نعم |
| `20261206125212` | نعم | نعم |
| `20261206125308` | نعم | نعم |
| `20261206134238` | نعم | نعم |
| `20261206134918` | نعم | نعم |
| `20261206135503` | نعم | نعم |
| `20261206135510` | نعم | نعم |
| `20261206135751` | نعم | نعم |
| `20261206135847` | نعم | نعم |
| `20261206143000` | نعم | نعم |
| `20261206145631` | نعم | نعم |
| `20261206145840` | نعم | نعم |
| `20261206150033` | نعم | نعم |
| `20261206150156` | نعم | نعم |
| `20261206150539` | نعم | نعم |
| `20261206151121` | نعم | نعم |
| `20261206152000` | نعم | نعم |
| `20261206152459` | نعم | نعم |
| `20261206220842` | نعم | نعم |
| `20261206221224` | نعم | نعم |
| `20261206221419` | نعم | نعم |
| `20261206225259` | نعم | نعم |
| `20261206230433` | نعم | نعم |
| `20261207131433` | نعم | نعم |
| `20261207131510` | نعم | نعم |
| `20261207131630` | نعم | نعم |
| `20261207131727` | نعم | نعم |
| `20261207131947` | نعم | نعم |
| `20261207132437` | نعم | نعم |
| `20261207132641` | نعم | نعم |
| `20261207132753` | نعم | نعم |
| `20261207132839` | نعم | نعم |
| `20261207133054` | نعم | نعم |
| `20261207141628` | نعم | نعم |
| `20261207155744` | نعم | نعم |
| `20261207160407` | نعم | نعم |
| `20261207204314` | نعم | نعم |
| `20261208112002` | نعم | نعم |
| `20261208112141` | نعم | نعم |
| `20261208113055` | نعم | نعم |
| `20261208184252` | نعم | نعم |
| `20261208184327` | نعم | نعم |
| `20261208184655` | نعم | نعم |
| `20261208184832` | نعم | نعم |
| `20261208235900` | نعم | نعم |
| `20261209090000` | نعم | نعم |
| `20261209105515` | نعم | نعم |
| `20261209110054` | نعم | نعم |
| `20261209120000` | نعم | نعم |
| `20261209170000` | نعم | نعم |
| `20261209190000` | نعم | نعم |
| `20261209200000` | نعم | نعم |
| `20261210160000` | نعم | نعم |
| `20261210160100` | نعم | نعم |
| `20261210160200` | نعم | نعم |
| `20261211190309` | نعم | نعم |

## Versions absent from Production

The following versions are in the branch and Local DB but are not in the Production migration history:

| Version | File | Decision |
|---|---|---|
| `20261204180000` | `20261204180000_branch_hours_management.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261206143000` | `20261206143000_convert_customer_branch_view_to_invoker.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261206152000` | `20261206152000_align_el_menzeh_p4014_branch_listings.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261208235900` | `20261208235900_require_customer_gps_for_catalog_orders.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261209090000` | `20261209090000_create_catalog_regions.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261209120000` | `20261209120000_enforce_catalog_region_availability.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261209170000` | `20261209170000_keep_catalog_visible_when_region_closed.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261209190000` | `20261209190000_create_catalog_order_with_location.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261209200000` | `20261209200000_expose_approved_branch_coordinates.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261210160000` | `20261210160000_hide_unverified_catalog_image_urls.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261210160100` | `20261210160100_secure_customer_store_branches_view.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261210160200` | `20261210160200_revoke_legacy_catalog_order_rpc.sql` | Keep in branch and replay in Local; do not apply to Production without review/approval |
| `20261211190309` | `20261211190309_jib_unified_catalog_pricing_orders_v02.sql` | M3 v0.2 — keep as test-only until approved |

## Classification of the historical 12 files

The first 12 missing versions were the 3 restored historical files and 9 later local files. They all replayed successfully in the isolated Local database. Replay success proves syntax/dependency compatibility on a clean local bootstrap; it does not prove every historical data patch is correct for Production.

| Version | File | Classification / decision |
|---|---|---|
| `20261204180000` | `20261204180000_branch_hours_management.sql` | Restored historical; Local replay passed. Compare resulting function/body with earlier definitions; retain history, do not cherry-pick alone. |
| `20261206143000` | `20261206143000_convert_customer_branch_view_to_invoker.sql` | Restored historical; Local replay passed. Superseded in intent by later branch-view hardening; retain history, do not replay separately. |
| `20261206152000` | `20261206152000_align_el_menzeh_p4014_branch_listings.sql` | Restored data patch; Local replay passed. Data/location-specific; keep out of Production until source evidence is revalidated. |
| `20261208235900` | `20261208235900_require_customer_gps_for_catalog_orders.sql` | Local GPS-required catalog RPC; Local replay passed. Superseded/overlaid by later location-aware definitions; keep historical sequence. |
| `20261209090000` | `20261209090000_create_catalog_regions.sql` | Local catalog regions; Local replay passed. Region policy needs semantic review; do not remove without a replacement plan. |
| `20261209120000` | `20261209120000_enforce_catalog_region_availability.sql` | Local region enforcement; Local replay passed. Later visibility policy changes behavior; compare semantics before any Production rollout. |
| `20261209170000` | `20261209170000_keep_catalog_visible_when_region_closed.sql` | Local catalog visibility policy; Local replay passed. Depends on evolving region policy; retain only as ordered history. |
| `20261209190000` | `20261209190000_create_catalog_order_with_location.sql` | Local GPS-required order RPC; Local replay passed. Later RPC and A3 revoke migration supersede portions; keep history. |
| `20261209200000` | `20261209200000_expose_approved_branch_coordinates.sql` | Local branch coordinate exposure; Local replay passed. Later secure branch-view migration supersedes public exposure; do not reapply independently. |
| `20261210160000` | `20261210160000_hide_unverified_catalog_image_urls.sql` | Local image-rights projection hardening; Local replay passed and A1 test passed. |
| `20261210160100` | `20261210160100_secure_customer_store_branches_view.sql` | Local customer branch-view hardening; Local replay passed and A2 test passed. |
| `20261210160200` | `20261210160200_revoke_legacy_catalog_order_rpc.sql` | Local revoke of no-GPS legacy RPC; Local replay passed and A3 test passed. |

## Important distinction

- All branch migration files were replayed in Local, including M3 v0.2.
- Production remains at 79 recorded migrations. The 13 missing versions are **not** a request to apply them to Production.
- M3 v0.2 was amended during test-driven repair: retain the GPS-required catalog RPC for authenticated users, revoke only the no-GPS overload, keep direct non-idempotent `create_order` inaccessible to clients, correct courier tier 3 to 25 DH above 13 km, and preserve the existing Manager audit snapshot fields.
