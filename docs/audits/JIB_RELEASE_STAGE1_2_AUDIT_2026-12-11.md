# JIB release pilot — stage 1/2 audit (2026-12-11)

## Scope and safety
- Repository: `hatimsawad/jib-platform`
- Working branch: `release/jib-pilot`
- No changes to `main`, Production deployments, live Supabase schema/data, paid plans, FILOVO, BLACKNESS, or merchant accounts.
- Live Supabase project inspected read-only: `eqktaqqkyubsiikelagl`.

## Fresh live counters (queried 2026-12-11)
| Metric | Count |
|---|---:|
| Applied migrations in `supabase_migrations.schema_migrations` | 79 |
| `auth.users` | 2 |
| `public.profiles` | 2 |
| `public.stores` | 1 |
| `public.store_branches` | 1 |
| `public.products` | 180 |
| `public.courier_profiles` | 0 |
| `public.orders` | 0 |
| `public.catalog_orders` | 0 |
| `public.catalog_order_items` | 0 |
| `public.catalog_import_stores` | 340 |
| `public.catalog_import_products` | 823 |
| `public.product_option_groups` | 48 |
| `public.product_options` | 288 |
| Public base tables | 21 |
| Public routines | 35 |

Catalog source distribution:
- Stores: 340 approved_for_import / authorized.
- Products: 820 public_listing and 3 not_public.
- All 823 imported products are original_required for image rights.
- All 48 option groups are inactive.

## Stage 1 changes on release/jib-pilot
1. Quarantined untested SQL migration:
   - Added exact SQL file to `docs/proposals/20261210120000_add_product_image_visual_review_v12.sql`.
   - Removed it from `supabase/migrations/` so ordinary migration push cannot pick it up.
   - This is a source-file move only; no SQL was executed.
2. Scoped Android workflow to `release/jib-pilot`; its matrix contains exactly three APK targets: Customer, Merchant, Courier. Manager remains web-only.
3. Scoped Cloudflare preview workflows to `release/jib-pilot`; removed the obsolete branch trigger.
4. Cloudflare build environment deliberately blanks Supabase URL, publishable key, and auth origin. It is disconnected from the live database. No test-project credentials exist yet.
5. Scoped primary build workflow to `release/jib-pilot`.
6. Playwright config uses viewport 390x844 and captures screenshots on every test; CI artifact upload includes test-results and playwright-report.
7. Workflow action references touched in the Cloudflare preview workflow were pinned to commit SHAs.

Commits:
- Proposal copy: `f8ba527df1a5ba8a4042ddc4efd13bbf63332e4c`
- Migration removed from migrations: `03f40615d1baf5955643f6b3cc5599cc57a67bc1`
- Cloudflare build workflow scoped: `fba5cd6ec87dcceebed09c935da533264113e729`
- Android workflow scoped to three APKs: `48b7795e327c263730d4b3676a85514a14687678`
- Cloudflare preview workflow scoped: `54d7dff8a141310051a591885c751d5b13895132`
- Playwright screenshot capture: `cc09b38d2c20d0b1796aa9c00b2b41ee8cdd1842`
- Build artifact retention update: `7cb43722fcdffeb8e08fb9206e07d51cc73b0f99`

## CI evidence
- Run `48812114883` — JIB build verification — SUCCESS.
  - npm install: success.
  - dependency audit step: success, but configured continue-on-error; success alone is not a clean-vulnerability guarantee.
  - unit/recovery checks and Vite build: success.
  - Playwright Chromium installation: success.
  - mobile workspace browser smoke tests: success.
  - This run preceded the later screenshot-capture config change; the next run must verify screenshot artifact creation.
- Run `48812106224` — Android three-matrix build — in progress at audit time. Three jobs only; APK artifacts not yet verified.
- Run `48812104147` / related Cloudflare preview attempts were cancelled or failed due overlapping pushes; no Cloudflare preview success is claimed.
- One earlier preview verification failed because `npm ci` was used without a committed package-lock. Corrected to `npm install --no-audit --no-fund`; a fresh successful run is still required.

## Stage 2 blocker
The connected Supabase account lists only one project, the live JIB project. No separate disposable project is connected. Do not use Supabase development branches or the live project as a substitute unless their isolation and plan implications are verified first.

Required user action: create a second free Supabase project for JIB testing and connect it to ChatGPT/Supabase. Do not place its credentials in repository files. Once connected, use its project ID for clean bootstrap and schema comparison.

## Outstanding stage 1 items
- Secret scanning of repository history is not yet evidenced; connected GitHub tools expose no secret-scanning alerts or code-search operation. Do not claim a clean scan.
- npm audit results need inspection from the CI artifact; audit step is non-blocking.
- Branch protection/rulesets cannot be read or changed through the connected GitHub actions available in this session.
- No full repository inventory/tree API is exposed here, so dead-file and dead-button removal is not complete.
- Cloudflare's latest Preview must be verified after the workflow edits; current Worker build has no Supabase backend configured.
- The Playwright screenshot artifact must be checked on a run containing commit `cc09b38` or later.

## Current release gate
NO-GO for field pilot. Stage 1 is partially implemented and CI evidence is mixed; Stage 2 is blocked on a separate Supabase test project. No production database changes were made.

## Additional findings from artifact and Vercel checks
- Dependency audit artifact from run `48812114883` was downloaded and inspected.
- npm audit reported 4 MODERATE findings, 0 high, 0 critical:
  - `@capacitor/assets` (direct dev dependency; affected through `node-html-parser`)
  - `node-html-parser` (transitive)
  - `css-select` (transitive)
  - `css-what` (transitive; advisories GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff)
- npm audit marked `fixAvailable: false` for these findings in the captured dependency tree. Do not force overrides without compatibility tests.
- Audit workflow is currently `continue-on-error: true`; therefore CI success does not mean the dependency tree is vulnerability-free.
- `package-lock.json` is not committed; the CI run generated it and uploaded it as an artifact. This is why `npm ci` was reverted to `npm install --no-audit --no-fund`.
- Vercel `jib-platform-web` environment-variable listing (without requesting decryption) shows JIB Supabase URL and publishable key are targeted to Production only. Comments explicitly reserve Preview/Development for an isolated test DB. No Preview/Development Supabase target was listed.
- Latest Vercel deployment for commit `6fcca05782a9e49736d9afda1dd18bc07d18acf7` is READY and Preview-targeted (target is null, not Production): `https://jib-platform-y13t197nm-hatilswad-7642.vercel.app`.
- Playwright run `48812114883` passed all mobile workspace browser smoke tests at the configured 390x844 viewport, but it ran before the new always-on screenshot setting. Screenshot artifact generation after the config change is not yet proven.
- Android workflow run `48812106224` contains exactly three jobs (Customer, Merchant, Courier). Customer APK built, package identity verified, and artifact uploaded as `JIB-Customer-Android-APK-v1.0.0`. Merchant was still building and Courier was queued at last check; full three-APK success is not yet proven.

## Current-head reruns and Stage 3 draft
- Latest release-head commits added a Stage 3 schema proposal: `docs/proposals/20261211_unified_brand_catalog_orders_v01.sql` (commit `7a397f2ad8fb85966aa615d7d3ef04ecc0b1f20e`). It is a draft only, uses a transaction ending in ROLLBACK, and has not been executed. It sketches brands, canonical brand products, branch-specific offers, mappings, markup controls, featured offers, and immutable order snapshots. It explicitly defers the catalog_orders bridge and reuses the existing idempotency mechanism pending further inspection.
- Re-runs on the later release head are active: build verification `48812995802`, Cloudflare preview `48812995517`, Android three-app matrix `48812986599`, and disconnected Cloudflare build verification `48812996234`. At the last poll, all were in progress or queued; no success is claimed yet.
- The Android workflow has three jobs only: Customer, Courier, Merchant. The earlier Android run `48812106224` successfully built and uploaded Customer and Merchant APKs; Courier was still building at last poll. The current-head run is required for final artifact proof.
