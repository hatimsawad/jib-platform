# JIB Production security package — A1/A2/A3
**Status: proposal package only. Not applied to Production.**  
**Production project:** `eqktaqqkyubsiikelagl` (blocked by explicit red gate).

## Findings motivating the package
The latest release audit identified a Critical `security_definer_view` condition on `public.customer_store_branches`: the live view selects branch address/precise coordinates under a definer context. A1/A2/A3 exist as unapplied migrations in the release branch. This package preserves their order and preconditions.

## Patch inventory
| Patch | Source migration | Existing SQL assertion | Intended outcome |
|---|---|---|---|
| A1 | `supabase/migrations/20261210160000_hide_unverified_catalog_image_urls.sql` | `supabase/tests/catalog_image_rights_a1.test.sql` | Customer projection returns no imported image URL unless written rights evidence is verified; source records are not deleted. |
| A2 | `supabase/migrations/20261210160100_secure_customer_store_branches_view.sql` | `supabase/tests/customer_store_branches_a2.test.sql` | Replace customer branch view with security-invoker and security-barrier view, expose only public listing columns; exclude address and precise coordinates. |
| A3 | `supabase/migrations/20261210160200_revoke_legacy_catalog_order_rpc.sql` | `supabase/tests/catalog_order_legacy_rpc_a3.test.sql` | Remove client execution on the legacy 5-argument catalog-order RPC; keep migration history/table records intact. |

## Pre-deploy review checklist
- [ ] Re-read exact 79 Production migration versions; do not reset or repair remote history.
- [ ] Verify A2 is compatible with actual grants and RLS on `stores` and `store_branches`; run positive anon listing and negative address/coordinate reads.
- [ ] Verify A1's private helper function grants and no public route bypasses the safe projection.
- [ ] Verify A3 has no remaining production client caller. It must be coordinated with the approved canonical M3 order path; never revoke while a production checkout client still depends on it.
- [ ] Run all three SQL assertion suites on Native Local in one clean replay.
- [ ] Run schema/function permission diff and post-patch Advisor inspection in isolated test environment.
- [ ] Export a schema-only snapshot and migration ledger before deployment; record the owner-approved migration IDs.
- [ ] Obtain a fresh written Production approval that names project ref, exact migration IDs, date/window and rollback/forward-fix plan.

## Safe recovery / rollback posture
- **A1:** if the projection fails, keep imported URLs hidden. Restore function behavior only through a forward correction that still withholds unlicensed URLs; do not revert to the earlier image-exposing projection.
- **A2:** if customers cannot list branches, repair grants/policies while preserving security_invoker and the restricted column list. Do not recreate a SECURITY DEFINER view or grant anon direct address/coordinate access.
- **A3:** if a legacy client is discovered, stop rollout and ship a compatible client/RPC transition first. Do not re-grant the legacy RPC just to restore a stale UI; use a forward compatibility RPC with ownership and GPS checks if an approved design requires it.
- All three changes are security-forward. The default recovery is a forward fix, not a downgrade to the pre-patch exposure.

## Current test evidence
The last successful Native Local workflow on `19a9c99` included the A1/A2/A3 SQL assertion files. That demonstrates the current branch's test suite passed in that run. It does **not** demonstrate that the candidate security changes are deployed on the hosted Production project. Production remains unchanged.
