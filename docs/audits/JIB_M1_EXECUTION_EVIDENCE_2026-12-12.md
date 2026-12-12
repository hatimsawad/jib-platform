# JIB M1 execution evidence and release baseline — 2026-12-12

**Base:** `release/jib-pilot` @ `19a9c99fd973d1c8b74f33adefd0b59e4f7f936b`  
**Audit branch:** `audit/m1-m2-design-20261212`  
**Scope:** JIB repository only. No Production SQL, no Production migrations, no main merge, no Production deploy, no project pause/delete, no billing changes.

## Executive status

**M1 is not closed.** The branch has a successful clean Supabase Native bootstrap and local E2E, but several requested exit conditions remain unmet: the 79-version Production baseline was not cloned and upgraded in a sandbox, package-lock is not committed at the repository root, Playwright covers only 390×844 and Arabic-only assertions, branch protection is disabled, and no current-head connected preview is proven.

## Verified evidence at base commit

| Item | Status | Evidence |
|---|---|---|
| Reference branch and commit | ✅ verified | GitHub branch API: `release/jib-pilot` at `19a9c99fd973d1c8b74f33adefd0b59e4f7f936b` |
| Supabase Native clean bootstrap | ✅ verified | [Run 76](https://github.com/hatimsawad/jib-platform/actions/runs/48958005156), success; Native stack, PostgreSQL, REST/Auth/Storage/Studio, reset, migration list |
| Local migration replay | ✅ verified | Run 76 log: `Finished supabase db reset on branch release/jib-pilot.`; all 92 migration files replayed |
| Local SQL assertion suites | ✅ verified | Run 76 log: `PASS: all baseline SQL assertion suites completed.` |
| Local legacy order E2E | ✅ verified, limited scope | Run 76: four local roles authenticated; one idempotent COD order; merchant acceptance; AUTO ASSIGN; courier picked_up→delivered; COD reconciled; courier settlement paid |
| Build/unit checks | ✅ verified | [Run 560](https://github.com/hatimsawad/jib-platform/actions/runs/48958005087), success |
| Playwright | 🟡 partial | Run 560: 7/7 tests passed at 390×844 only |
| French UI checks | ❌ missing | Existing browser spec asserts Arabic strings; no French locale assertions found |
| Desktop 1440×900 | ❌ missing | Existing Playwright config has one 390×844 viewport |
| Root package-lock | ❌ missing | Not present in Git tree at base commit; generated only inside CI artifact |
| npm audit | 🟡 reviewed | 4 moderate, 0 high, 0 critical; all four `fixAvailable=false`; no upgrades made |
| Dead-code inventory | 🟡 partial | Knip reports two unreferenced Edge Function entrypoints and `@capacitor/android`; do not delete without checking platform/runtime references |
| Exact duplicate files | 🟡 identified | Two branch-view migrations have identical bytes: `20261206135503_convert_customer_branch_view_to_invoker.sql` and `20261206135510_convert_customer_branch_view_to_invoker.sql`; do not delete historical migrations |
| Branch protection | ❌ disabled | GitHub branch metadata reports `protected=false`; no ruleset configured |
| Cloudflare preview | ✅ deployed, disconnected | [Run 167](https://github.com/hatimsawad/jib-platform/actions/runs/48958005100); current base commit; URL below |
| Vercel preview | ✅ READY, current commit | Deployment metadata matches base commit; URL below |
| Production | ⛔ untouched | No SQL, migration, deploy, ENV, project, or branch-main changes performed in this work |

### Current previews at base commit

- Vercel READY: https://jib-platform-nmb929z2g-hatilswad-7642.vercel.app
- Cloudflare preview: https://release-jib-pilot-jib-platform.hatilswad.workers.dev
- Cloudflare unique deployment: https://fce0e7ba-jib-platform.hatilswad.workers.dev

Cloudflare is explicitly built with empty Supabase URL/key and is UI-only. Vercel deployment metadata confirms the branch and commit, but no live order flow was validated through that URL. These links identify the base commit, not this audit branch.

## Migration reconciliation — 12 historical/local candidates + M3 v0.2

The current branch has 92 migration files. The last documented Production history has 79 applied versions. The 13-version difference consists of 12 historical/local candidates below plus M3 v0.2. The 79-version Production count is from the 2026-12-11 read-only audit record; it was not re-queried because this work must not issue SQL against Production.

| Version / file | Class | Decision | Reason / safe next action |
|---|---|---|---|
| `20261204180000_branch_hours_management.sql` | History / possible duplicate | 🟡 retain; compare first | Columns and branch-open helper already existed in the 2026-12-11 Production review. Compare exact function body and dependencies; never replay independently. |
| `20261206143000_convert_customer_branch_view_to_invoker.sql` | History / superseded | 🟡 retain as history | Later hardened view migration `20261210160100` supersedes intent. Do not apply independently. |
| `20261206152000_align_el_menzeh_p4014_branch_listings.sql` | Data patch | ⛔ needs owner evidence | Location/branch-specific patch. Revalidate exact owner-supplied source and intended branch; no production data patch without fresh approval. |
| `20261208235900_require_customer_gps_for_catalog_orders.sql` | History / RPC overlap | 🟡 retain in sequence | Later location-aware catalog-order definitions overlap it. Keep historical ordering; select one canonical RPC in the test design. |
| `20261209090000_create_catalog_regions.sql` | Schema / policy dependency | 🟡 review | Creates regions and backfills import rows. Define whether region gates discovery, ordering, both, or neither before selecting rollout. |
| `20261209120000_enforce_catalog_region_availability.sql` | Conflict | ❌ do not apply as-is | Availability enforcement conflicts with later catalog-visible-when-region-closed behavior. Rewrite after policy decision. |
| `20261209170000_keep_catalog_visible_when_region_closed.sql` | Conflict / stale assumptions | ❌ rewrite or archive | Comment assumptions conflict with preceding region table creation; it removes region filtering. Do not preserve both contradictory policies blindly. |
| `20261209190000_create_catalog_order_with_location.sql` | Duplicate / RPC conflict | 🟡 compare and consolidate | Overlaps the earlier location-aware RPC. Compare signature, auth, price-source validation, and side effects before choosing a single implementation. |
| `20261209200000_expose_approved_branch_coordinates.sql` | Security conflict / superseded | ❌ do not apply | Later customer branch view intentionally removes precise address/coordinates from public projection. |
| `20261210160000_hide_unverified_catalog_image_urls.sql` | Security candidate A1 | 🟡 keep for isolated validation | Local A1 assertion passed. Port/validate only against isolated baseline and test unlicensed images remain hidden. |
| `20261210160100_secure_customer_store_branches_view.sql` | Security candidate A2 | 🟡 keep for isolated validation | Local A2 assertion passed. Validate security_invoker, minimal columns, grants and RLS. |
| `20261210160200_revoke_legacy_catalog_order_rpc.sql` | Security candidate A3 | 🟡 keep for isolated validation | Local A3 assertion passed. Confirm all clients use the safe RPC before any future permission change. |
| `20261211190309_jib_unified_catalog_pricing_orders_v02.sql` | M3 v0.2 | 🟡 test-only | M3 migration replays locally; it is not approved for Production. Complete replay/constraints/backfill review and compare its schema effects before proposing a separate migration. |

**Important count reconciliation:** the 12 rows above are the non-M3 missing candidates. M3 v0.2 is the 13th branch-only version in the 92-versus-79 arithmetic. The earlier migration matrix groups the 12 historical/local candidates separately from M3.

## Bootstrap paths and what has actually been compared

1. **Clean bootstrap:** proven. Run 76 starts an empty Native stack and replays all 92 branch migrations successfully.
2. **Production-baseline upgrade path:** not proven. No isolated clone of the 79-version Production schema was created, and no 79→selected-migrations upgrade rehearsal was performed.
3. **Schema diff between the two paths:** not proven. A clean replay is not a substitute for the requested 79-version baseline comparison.
4. **No Production SQL was issued.** The missing comparison must be done from a sanitized, owner-authorized baseline dump or a separately authorized test environment—not by querying or modifying Production from this audit.

## Dependency audit evidence

CI artifact: [dependency audit and generated lock artifact](https://github.com/hatimsawad/jib-platform/actions/runs/48958005087/artifacts).

- npm audit: 4 moderate / 0 high / 0 critical.
- Findings: `@capacitor/assets` (direct), `css-select`, `css-what`, `node-html-parser` (transitive).
- `fixAvailable=false` for all four at audit time. No arbitrary upgrades were made.
- The artifact contains a generated `package-lock.json`, but it is not committed at repository root. CI currently uses `npm install`, not `npm ci`; reproducibility remains incomplete.
- Knip: `supabase/functions/admin-invite-courier/index.ts`, `supabase/functions/courier-location/index.ts` flagged as unused; `@capacitor/android` flagged as unused. These need import/runtime/deployment reference review before deletion.
- Exact duplicate migration pair listed above. Preserve migration history; no file was deleted.

## M1 work still required

1. Obtain and review a canonical root package-lock from the CI artifact; commit it only on a dedicated child branch, then switch CI to `npm ci` after lock parity is verified.
2. Add Playwright projects/tests for 390×844 and 1440×900, and test real French locale strings after locating/implementing the actual language switch; do not fake French by asserting Arabic.
3. Separate workflow intent explicitly: **Debug smoke offline** (disconnected UI APK) and **Pilot connected build** (Native Local/test-only credentials, never Production).
4. Add machine-readable release status JSON and README gate checklist; inventory old services read-only.
5. Finish code-reference analysis before any dead-code deletion.
6. Prepare A1/A2/A3 isolated test packages and rollback notes; do not execute on Production.
7. Enable branch protection only through a supported repository settings action and verify read-back. Current connection is read-only for this setting.
8. Perform 79-baseline upgrade rehearsal and schema diff using an owner-approved sanitized baseline.

## M1 exit gate

**NOT PASSED.** A clean bootstrap and green CI are established, but the baseline-upgrade comparison, lockfile commit, desktop/French browser coverage, branch protection, and current-head mobile-accessible test preview are not all proven.
