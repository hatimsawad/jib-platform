# JIB M1 — Release baseline audit
**تاريخ المراجعة:** 2026-12-12  
**Base:** `release/jib-pilot` @ `19a9c99fd973d1c8b74f33adefd0b59e4f7f936b`  
**Working branch:** `chore/m1-release-baseline-2026-12-12`  
**Scope:** Repository and metadata inspection only. No Production SQL or schema changes.

## Executive result
- Branch head confirmed at `19a9c99`; branch is currently unprotected. The GitHub integration can read repository and branch metadata but its branch-protection endpoint returned HTTP 403, so protection could not be enabled through the connected tool.
- Supabase reports 79 applied migration versions. The release tree contains 91 migration files. The 12 local-only versions are classified below. No missing migration was applied or repaired in Production.
- Root `package-lock.json` is absent. The CI workflow currently creates it as an artifact after `npm install`; root dependency versions are pinned in `package.json`.
- Playwright currently uses only 390×844. French UI is not implemented in `src/main.jsx`; no French toggle or locale selector was found. A test may record this as a launch gap, not pretend translation exists.
- Latest commit CI: build verification, Supabase Native Local bootstrap, Android debug build, Cloudflare preview, secret-history scan, and mobile preview verification all completed successfully on commit `19a9c99`. This is baseline evidence, not evidence for changes in this branch.
- Vercel has a READY preview built from exactly `19a9c99`; see deployment evidence in the release report. Production aliases/ENV were not changed.

## Migration difference — all 12 files absent from Production ledger
| Migration | Classification | Decision | Reason / required next step |
|---|---|---|---|
| `20261204180000_branch_hours_management.sql` | Missing prerequisite / likely out-of-ledger schema effect | HOLD — reconcile before Production | Later *recorded* migration `20261206134918` references `hours_mode`, but replaying only the 79 recorded versions failed because that column did not exist. This file adds the required columns/function and rewrites `create_order`. Strong evidence of an unrecorded prerequisite or manual schema change in Production. A local-only replay now includes it as an inferred prerequisite; this is not authority to apply it or repair Production history. |
| `20261206143000_convert_customer_branch_view_to_invoker.sql` | Superseded security change | DO NOT APPLY separately | Earlier A2-like version. The later `20261210160100` is the reviewed A2 candidate and omits address/precise coordinates while using `security_invoker`. |
| `20261206152000_align_el_menzeh_p4014_branch_listings.sql` | Data patch | HOLD — row audit + owner confirmation | Changes two import listing rows using a supplied map link; explicitly does not assert coordinates and sets partnership unverified. Must compare exact target rows and evidence before a data patch. |
| `20261208235900_require_customer_gps_for_catalog_orders.sql` | Legacy catalog-order conflict | DO NOT APPLY standalone | Retains and extends the old `catalog_orders` write path. M3 v0.2 plus A3 retire that path; applying this alone reactivates a competing order model. |
| `20261209090000_create_catalog_regions.sql` | M3/M4 schema | HOLD — sequence after M3 review | Creates and backfills catalog regions. Needs duplicate/region semantics review and audit of generated region rows. It is not an emergency security patch. |
| `20261209120000_enforce_catalog_region_availability.sql` | Conflict / superseded behavior | DO NOT APPLY | Gates customer directory and requests on region availability. The later `20261209170000` replaces this behavior; neither should be applied without resolving the current product rule. |
| `20261209170000_keep_catalog_visible_when_region_closed.sql` | Conflict / behavior override | REWRITE before use | Replaces the prior region gate and sets `is_orderable=true` for the imported directory projection. This conflicts with the requirement that only a fully ready, approved, open branch is orderable. |
| `20261209190000_create_catalog_order_with_location.sql` | Legacy catalog-order path | DO NOT APPLY standalone | Creates a location-required RPC for `catalog_orders`; superseded by the unified canonical order path and A3 retirement. Preserve only as migration history. |
| `20261210160000_hide_unverified_catalog_image_urls.sql` | A1 security | PREPARED — not applied | Hides imported image URLs unless rights are verified. Candidate is `supabase/migrations/20261210160000...`; test: `supabase/tests/catalog_image_rights_a1.test.sql`. Apply only after explicit Production approval. |
| `20261210160100_secure_customer_store_branches_view.sql` | A2 security | PREPARED — not applied | Recreates the customer branch view as `security_invoker`, with minimum public columns and no address/precise coordinates. Test: `supabase/tests/customer_store_branches_a2.test.sql`. Apply only after explicit Production approval. |
| `20261210160200_revoke_legacy_catalog_order_rpc.sql` | A3 security / API retirement | PREPARED — sequence with M3 | Revokes the old 5-argument catalog-order RPC. Test: `supabase/tests/catalog_order_legacy_rpc_a3.test.sql`. Do not apply alone while old client flows might depend on it; retire the legacy flow as a coordinated release. |
| `20261211190309_jib_unified_catalog_pricing_orders_v02.sql` | M3 schema | HOLD — M3 review gate | Adds normalized brands/products/offers, versioned tariffs, canonical pricing/order logic and image-rights metadata. 21 local assertions reportedly passed; production is not migrated and UI wiring is incomplete. |

### Important history rules
- The two applied files `20261206135503_convert_customer_branch_view_to_invoker.sql` and `20261206135510_convert_customer_branch_view_to_invoker.sql` have the same content/blob SHA. Both version records are historical. **Do not delete, rename, edit, or rewrite either applied migration.**
- Do not apply the 12 files as a batch and do not run migration repair to make local and remote ledgers look equal.
- The 79 Production migration records remain untouched. The only safe migration strategy before a future Production approval is: (1) replay the exact 79 applied SQL versions into a disposable isolated database using an audited baseline manifest, (2) verify schema/catalog/function/policy parity against a schema-only export of the intended 79-version state, (3) select and order only the required 12 migration files, (4) replay the resulting candidate sequence from a clean Native Local stack and run all SQL suites, and (5) obtain separate written Production approval for each actual Production migration operation.
- A full reset of the release branch's 91 files is not equivalent to a 79-version Production bootstrap followed by a selected upgrade. Both paths need a schema-and-data-shape comparison before M1 can pass.

## Dependency and duplicate audit
- `package.json` pins direct dependency versions. `package-lock.json` is not in the repository root.
- Latest CI audit artifact reports 4 moderate vulnerabilities, 0 high, 0 critical; all reported fixes are unavailable. Findings include `@capacitor/assets` (direct), `node-html-parser`, `css-select`, and `css-what`. Do not run a blanket upgrade.
- Exact file duplicate: the two migration files noted above. Keep both for applied history.
- Knip lists `supabase/functions/admin-invite-courier/index.ts` and `supabase/functions/courier-location/index.ts` as unused; both are deployed Edge Function entrypoints, so these are not safe deletion candidates. `@capacitor/android` is also used by native build configuration; don't remove it based only on static import analysis.
- No source files or migrations were deleted in this audit.

## CI split to target
1. **Debug smoke offline:** Node unit tests, Vite build, Playwright mobile+desktop workspaces, no Supabase project credentials or remote DB.
2. **Pilot connected build — Supabase Native Local only:** starts the ephemeral Native stack, replays the reviewed local migrations, runs SQL assertions and local E2E against synthetic fixtures. “Connected” means connected to the ephemeral Native Local stack, not the hosted Production project.
3. Release branch protection should require PRs and both required CI checks, block force-push and deletion. GitHub connector cannot enable these rules because the protection write/read endpoint is denied; enable from GitHub mobile UI (instructions in the parent report).

## M1 acceptance status
| Gate | Status | Proof / gap |
|---|---|---|
| 79 remote / 91 local difference classified | ✅ documented | Supabase migration metadata + release tree inspected; 12 missing versions classified above. |
| Recreate Production baseline from the 79 applied versions | 🟡 not demonstrated | Existing Native Local workflow currently resets from all branch migrations; a 79-version replay manifest and parity proof are still required. |
| Root lockfile committed | ❌ not yet | Missing at baseline. CI-only lock generation is not a repository lockfile. |
| npm audit reviewed | ✅ baseline reviewed | 4 moderate, 0 high/critical, no available automated fix. |
| Branch protection | ⛔ access unavailable | `protected=false`; connector received 403. Requires mobile GitHub settings action. |
| Desktop 1440×900 Playwright | 🟡 configured work pending | Existing config only uses mobile. |
| French coverage | ❌ product gap | No French locale/toggle found. Tests must mark this honestly until M5 implements translations. |
| Offline vs Native Local CI separation | 🟡 baseline split documented | Workflow changes and successful runs on this branch required. |
| Status inventory and release gates | ✅ documented | See `JIB_RELEASE_BASELINE_2026-12-12.json`, this file and release checklist. |
| A1/A2/A3 package prepared, not applied | ✅ source + tests exist; review pending | No Production change made. |

## Red-line confirmation
No SQL was executed against `eqktaqqkyubsiikelagl`. No Production environment, deployment, domain, Worker, or Supabase/Vercel project was changed. No other user project was read or modified.


## Replay dependency discovery — 2026-12-12

- Workflow run: [48974422943](https://github.com/hatimsawad/jib-platform/actions/runs/48974422943).
- The local stack booted successfully, but the first 79-version replay failed at recorded migration `20261206134918_restrict_branch_detail_access_and_secure_hours_updates.sql` because `public.store_branches.hours_mode` was absent.
- The local-only file `20261204180000_branch_hours_management.sql` adds `hours_mode`, `timezone`, `opening_hours`, and `availability_override`, plus `is_branch_open_now(uuid)`; the later recorded migration assumes those columns exist. The former is absent from the 79-version remote history.
- This is now classified as a likely out-of-ledger prerequisite / schema-history drift. No Production SQL was run to see whether the live schema has these fields, and no migration history was repaired.
- The Native Local workflow has been revised to replay 79 recorded versions + this inferred prerequisite + A1/A2 (expected 82 local ledger entries) before the clean 91-file branch replay. Results are pending on the latest PR head.
- Final Production migration resolution remains ⛔ blocked until a separate written approval; do not run migration repair or batch apply.


## Verification on PR #15 — commit 699e1b045986cc095f8431a475339a58136d3fe0

**Run evidence (all three completed with conclusion success):**
- Debug Smoke Offline: [run 48975493844](https://github.com/hatimsawad/jib-platform/actions/runs/48975493844).
- Supabase Native Local: [run 48975493840](https://github.com/hatimsawad/jib-platform/actions/runs/48975493840).
- Vercel Preview Build Verification: [run 48975493829](https://github.com/hatimsawad/jib-platform/actions/runs/48975493829).
- Vercel preview deployment: `jib-platform-nna6u09zv-hatilswad-7642.vercel.app`, READY, exact commit above. Project SSO protection is enabled; the owner must be signed into the permitted Vercel team on the phone. This is not an unrestricted public preview.
- Evidence artifacts: [Native Local evidence (7-day retention)](https://github.com/hatimsawad/jib-platform/actions/runs/48975493840/artifacts/16617575958), [Debug screenshots/videos + audit + lockfile (7-day retention)](https://github.com/hatimsawad/jib-platform/actions/runs/48975493844/artifacts/16617316397).

### What Native Local proved
- Native Local runtime started; PostgreSQL, REST, Auth, Storage and Studio smoke checks passed.
- A reconstruction using the 79 migration versions listed by Production **failed when replayed alone**: recorded migration `20261206134918` expected `store_branches.hours_mode`, which was absent. This proves a schema/history dependency outside the 79-version ledger; it does not prove the exact live Production cause.
- Adding the release-branch `20261204180000_branch_hours_management.sql` as an inferred local prerequisite, then selected A1 and A2, produced exactly 82 local migration records and succeeded. This is a reconstruction aid only, not authorization to apply H0 or repair Production history.
- A clean full replay of all 91 release files also succeeded.
- The schema catalogue comparison was captured as an inspection artifact, not asserted equal: the 82-version reconstruction intentionally excludes nine branch-only migrations. Its diff records M3-related relations/views/functions and policies (including brands, brand_products, branch_product_offers, featured_offers, catalog_regions, image assets and versioned pricing), plus the A3 legacy RPC retirement. These are meaningful differences, not noise to suppress. The full diff is in the Native artifact at `migration-replay/schema-diff-unselected-branches.patch`.
- SQL assertions passed: A1, A2 and A3; JIB V2 security; RLS matrix with `RLS_MATRIX_PASSED=25`; M3 v0.2 with `M3_V02_TEST_PASSED=21`. These tests ran against the full local 91-file replay where applicable; they are not evidence of Production deployment.
- The M4 local catalogue export is synthetic/local only: 49 imported-store rows, 55 product rows, 8 stores with products, 0 source images; partnership status unverified for all 49; prices are public_listing for all 55; original image rights required for all 55. This confirms these records must not be presented as approved real branches/prices/imagery.
- Existing local order E2E passed: one idempotent COD order created, merchant_accept triggered auto-assignment, courier delivered, COD reconciled and courier wage settlement paid. It is a regression for the legacy `merchant_accept` path, **not courier_purchase**. It does not close M2.
- The local E2E order total was 89 MAD: subtotal 77, delivery fee 12, courier delivery wage 10, distance method Haversine. All values were synthetic and the order existed only in Native Local.

### Offline Playwright results
- 16 tests executed: 14 passed, 2 skipped (French locale selector absent on each viewport). No failed tests.
- Five workspaces/routes plus customer-private-label and sign-up checks passed on both 390×844 and 1440×900.
- Screenshots and WebM recordings are in the Debug artifact.
- French translation is still a product gap for M5; skip status is not a French-pass result.

### Revised M1 acceptance matrix
| Gate | Status | Evidence / remaining condition |
|---|---|---|
| 12 migrations classified | ✅ | Matrix above; no Production apply. |
| 79 recorded version replay in isolation | ❌ | Missing `hours_mode` prerequisite at recorded migration 20261206134918. |
| 79 + inferred H0 + selected A1/A2 | ✅ local reconstruction | Native run 48975493840, 82 migration records. H0 still needs Production history reconciliation. |
| Full release bootstrap | ✅ | Native reset of all 91 migrations succeeded. |
| 82-vs-91 schema diff | 🟡 | Captured for review; not declared equivalent because nine branch-only migrations are intentionally excluded. |
| Root package-lock and npm ci | ✅ | Root `package-lock.json` committed; npm ci passed on PR. |
| npm audit | ✅ reviewed | 4 moderate; 0 high; 0 critical; `fixAvailable=false`; no blanket updates. |
| Branch protection | ⛔ owner action | GitHub connector returned 403 for protection API; branch remains unprotected. |
| Playwright 390×844 + 1440×900 | ✅ | 14 passed, 2 French skips, 0 failures; screenshot/video artifact. |
| French | ❌ | Not implemented; M5. |
| CI Debug + Native Local + Preview Build | ✅ | All three runs passed for commit 699e1b0. |
| Vercel link usable on phone | 🟡 | Exact-commit deployment READY, but SSO protection requires owner/team sign-in. |
| A1/A2/A3 package | ✅ local tests / ⛔ Production | Assertions passed locally; live critical Production finding remains until separately authorized patch. |
| M1 overall exit | 🟡 | Do not close until the 79-version/H0 ledger discrepancy is reconciled, branch protection is enabled, and owner confirms access to the SSO preview (or a separate protected temporary phone preview is authorized). |
