# JIB — M1/M2 live verification and M3 static review
**Date:** 2026-12-11  
**Branch:** `release/jib-pilot`  
**Repository:** `hatimsawad/jib-platform`  
**Production project:** `eqktaqqkyubsiikelagl`  
**Scope:** Read-only production inspection; no production writes, no migrations, no SQL DDL, no merge, no Production deployment.

## 1. Executive result
- **Release decision: NO-GO.**
- Supabase quoted the new project at **$0/month**, but project creation was rejected because the account has reached the maximum of **2 active free projects**. No project was created. No project was paused/deleted and no upgrade was requested.
- Production remains `ACTIVE_HEALTHY`; all counts below were read live using SELECT-only queries.
- Latest branch commit: `cbf09c53263fd4bb2d7fc4972741be6a3a366564`.
- CI for that commit passed unit tests, build, and mobile Playwright workspace smoke tests. This is not proof of an end-to-end order lifecycle.

## 2. Live production counters (2026-12-11)
| Object | Live count |
|---|---:|
| auth.users | 2 |
| public.profiles | 2 |
| public.stores | 1 |
| public.store_branches | 1 |
| public.products | 180 |
| public.courier_profiles | 0 |
| public.orders | 0 |
| public.catalog_orders | 0 |
| public.catalog_order_items | 0 |
| public.catalog_import_stores | 340 |
| public.catalog_import_products | 823 |
| public.product_option_groups | 48 |
| public.product_options | 288 |
| Applied migration versions in production | 79 |
| SQL migration files on release branch | 91 |

Image-rights evidence remains unverified for all 823 imported products according to the current project audit record; the present customer-safe image projection must be corrected and tested before public catalogue use.

## 3. M1 — environment and migration reconciliation

### Supabase test project gate
- Cost quote: `0 USD/month`.
- Creation attempt: rejected by Supabase with the free-project cap message (2 active free projects).
- Result: **no `JIB-Pilot-Test` project exists**. The user authorized only a $0 project; pausing/deleting another project or upgrading is outside that authorization.

### Migration file reconciliation
The branch contains 91 SQL migration files. Production records 79 applied versions. The 12 files not present in production migration history reconcile as **3 restored historical files + 9 later local files**:

| File | Classification | Decision |
|---|---|---|
| `20261204180000_branch_hours_management.sql` | Restored historical | 🟡 Columns and `is_branch_open_now` already exist in production; compare function/body and earlier applied migrations before deciding whether to archive as duplicate or retain as historical-only. Do not replay. |
| `20261206143000_convert_customer_branch_view_to_invoker.sql` | Restored historical | 🟡 Superseded in intent by the later hardened branch-view migration `20261210160100`; do not apply independently. |
| `20261206152000_align_el_menzeh_p4014_branch_listings.sql` | Restored data patch | ⛔ Data-only patch tied to owner-supplied location evidence; test against staged data and require explicit data/merchant approval before any production use. |
| `20261208235900_require_customer_gps_for_catalog_orders.sql` | Local remaining | 🟡 Candidate behavior, but it introduces/overwrites the legacy catalog RPC. Reconcile with the later location-aware RPC before selecting one canonical definition. |
| `20261209090000_create_catalog_regions.sql` | Local remaining | 🟡 Creates region management and backfills import rows. Region-based availability policy is unresolved; test only after deciding whether regions gate discovery, ordering, both, or neither. |
| `20261209120000_enforce_catalog_region_availability.sql` | Local remaining | ❌ Conflicts with the later `20261209170000` visibility behavior; must not be applied as a sequence without redesign. |
| `20261209170000_keep_catalog_visible_when_region_closed.sql` | Local remaining | ❌ Contradictory assumptions: its comment says no `catalog_regions` table, although the preceding local migration creates it. It also removes region filtering. Rewrite/replace after policy decision. |
| `20261209190000_create_catalog_order_with_location.sql` | Local remaining | 🟡 Duplicate location-aware catalog-order implementation; does not enforce region availability. Do not apply until the canonical catalog-order path is selected. |
| `20261209200000_expose_approved_branch_coordinates.sql` | Local remaining | ❌ Superseded by `20261210160100`, which intentionally removes address and precise coordinates from the public view. Do not apply. |
| `20261210160000_hide_unverified_catalog_image_urls.sql` | Local remaining | 🟡 High-priority security candidate. Current production helper still returns any HTTPS image URL without checking rights evidence; port and test this guard in isolation. |
| `20261210160100_secure_customer_store_branches_view.sql` | Local remaining | 🟡 High-priority security candidate. Current public view includes address/latitude/longitude and is not security-invoker. Test the least-privilege view and RLS/grants in isolation. |
| `20261210160200_revoke_legacy_catalog_order_rpc.sql` | Local remaining | 🟡 High-priority security candidate. Current legacy five-argument catalog-order RPC remains executable by authenticated users and does not require GPS. Test revocation and compatibility before production approval. |

**M1 conclusion:** clean-room migration replay and schema comparison are blocked by the absent test project. No migrations were run.

### Preview wiring evidence
- Cloudflare workflow run `48813077354` on the current branch head completed successfully. It built a disconnected UI with empty Supabase URL/key and deployed preview:
  - `https://release-jib-pilot-jib-platform.hatilswad.workers.dev`
  - unique deployment: `https://8396d02e-jib-platform.hatilswad.workers.dev`
- The Cloudflare preview is deliberately disconnected from a database; this does **not** prove order or auth functionality.
- Vercel project `jib-platform-web` has READY preview deployments, but the newest deployment in the inspected list points to commit `7a397f2...`, not current branch head `cbf09c5...`. Current-head Vercel Preview is therefore **not proven**.

## 4. M2 — release hygiene

### CI and dependency audit
Latest current-head build run: `48813077497`  
Latest current-head preview verification: `48813077725`  
Both completed successfully on `cbf09c53263fd4bb2d7fc4972741be6a3a366564`.

The build run executed:
- dependency installation,
- `npm audit --json`,
- unit tests and Vite build,
- Playwright Chromium install,
- mobile workspace smoke tests,
- artifact upload.

Audit result from the run log:
- 4 moderate, 0 high, 0 critical.
- `@capacitor/assets` (direct), `css-select`, `css-what`, `node-html-parser` (transitive).
- `fixAvailable: false` for all four findings.
- Audit step is `continue-on-error: true`; green CI does not mean the vulnerabilities are fixed.
- No dependency upgrade was made because the audit reports no safe automatic fix.

### Branch protection
- GitHub branch listing reports `protected: false` for `release/jib-pilot`.
- Repository rulesets endpoint returned an empty list.
- Therefore branch protection is **not enabled/proven**. The available GitHub connection did not provide a supported write operation to enable it.

### Secret scanning
- GitHub code search for the term `secret` returned 0 results but `incomplete_results: true`; this is not a full scan.
- Secret-scanning alert/history endpoints were not available through the connected GitHub read interface.
- No claim that repository history is clean is justified. Secret scanning remains **unproven**.

### Dead code and duplicate files
- No deletion or cleanup was performed. No complete static dead-code/duplicate-file inventory has yet been generated. This remains outstanding.

## 5. M3 — static review of `docs/proposals/20261211_unified_brand_catalog_orders_v01.sql`

**Status:** draft only, not a migration, not executed, not tested. Keep it under `docs/proposals`.

### Confirmed existing production behavior
- `private.order_request_keys` has a unique primary key on `(user_id, request_id)` and a unique index on `order_id`.
- `public.create_order_idempotent` reserves that key and calls `public.create_order`; it returns the existing order on a repeated request. A concurrency test is still required.
- `public.create_order` calculates Haversine distance in the database, checks branch opening and product price/options on the server, and snapshots:
  - order delivery fee and courier fee in `orders`,
  - item name, unit price, quantity, customization snapshot and customization total in `order_items`.
- Current server tariff functions return:
  - courier: 10 DH through 5 km, 20 DH through 13 km, 25 DH above 13 km;
  - customer: 12 DH through 5 km, 22 DH through 13 km, 30 DH through 20 km, 50 DH above 20 km.
- Current tariffs are hard-coded in immutable database functions. `delivery_settings` is only a singleton enable/flat-value table, not the requested editable tier tables with history.

### Blocking defects/gaps in proposal v0.1
1. **Not replay-safe:** the three `ALTER TABLE ... ADD CONSTRAINT` statements for product/order/item markup checks are unguarded. A second run fails even though the proposal describes guarded/replayable additions.
2. **Tariff tables absent:** no customer/courier distance-band tables, effective dates/versioning, audit trail, or manager update API.
3. **Snapshot incomplete:** adds `markup_total_mad` and `markup_dh_snapshot` columns but no RPC changes populate them. It does not snapshot the active tariff version or explicit calculation method. Existing fee columns already snapshot amounts, but editable pricing needs immutable version references and tests.
4. **Order path not unified:** current `create_order` still reads `products` and current fee functions; the proposal does not modify order creation to resolve `brands`, `brand_products`, `branch_product_offers`, verified price source, or markup.
5. **Markup precedence not implemented:** comments defer precedence. Required rule must be enforced server-side: product-level enabled markup overrides brand-level markup; never add both; default zero; never enable without approval.
6. **Cross-record integrity incomplete:** `branch_product_offers` does not guarantee that its branch, brand product, and optional operational product belong to the same brand/store. Add composite constraints or a server-side invariant trigger.
7. **Price trust not enforced end-to-end:** the proposal defines `merchant_confirmed`, but does not wire the customer projection and order RPC to reject unconfirmed/public-listing prices.
8. **Manager access absent by design:** new tables enable RLS but define no manager policies, grants, RPCs, or audit triggers. Therefore the requested Dashboard cannot CRUD them yet. Do not solve this by broad grants or disabling RLS.
9. **Image workflow incomplete:** image fields are direct URLs, not Storage object paths. Rights enum omits required `ai_generated` and `stock` provenance types; no upload/review/approval workflow or immutable evidence audit is included.
10. **Featured-offer validation incomplete:** it checks target exclusivity and date order, but not that the target is approved, available, tied to an approved/open branch, or audited through the existing manager audit log.
11. **Backfill/uniqueness plan missing:** no deterministic mapping/backfill, duplicate detection report, collision policy, or post-backfill NOT NULL/uniqueness validation is supplied.
12. **Security tests absent:** no role matrix, RLS tests, manager RPC permission tests, or customer-safe view tests.

### M3 design direction before test execution
- Reuse existing `order_request_keys` and `create_order_idempotent`; do not create a second idempotency system.
- Keep `orders` as the canonical order table. `catalog_orders` is empty but must remain read-only/archived only after a separately approved migration and compatibility plan.
- Introduce versioned editable customer/courier tariff tables with manager-only RPCs and audit records. Store tariff version IDs, calculated distance, distance method, fee amounts and markup totals on each order at creation.
- Implement brand/product/branch resolution and price trust checks inside server-side order RPCs, not client-side.
- Keep markup disabled and zero by default; product setting overrides brand setting.
- Design Storage object ownership, rights evidence, reviewer identity/time, and public projection before exposing image URLs.
- Preserve RLS and build role-specific policies/RPCs before connecting Manager UI.

## 6. Risks and approval gates
- ⛔ Creating a test project is blocked by the free-project cap. No other project will be paused/deleted and no upgrade will be attempted.
- ⛔ Production SQL/migrations remain prohibited without fresh written approval.
- ⛔ No production deployment, merge to `main`, destructive cleanup, spending, or access to FILOVO/BLACKNESS was performed.
- Security findings in the current production view and legacy RPC are documented only; they require test-first remediation and separate production approval.

## 7. Next safe steps
1. Resolve the Supabase free-project cap without deleting/pausing/upgrading anything, or explicitly authorize a different safe test-environment arrangement.
2. Complete the migration-by-migration comparison, especially the 3 restored files and 9 local files above.
3. Produce a complete repository secret-history scan using a supported scanner and a full dead-code/duplicate inventory.
4. Revise M3 proposal into a testable v0.2 only after the environment exists; then run clean bootstrap, idempotency concurrency tests, RLS tests, and schema diff.

**Final release gate: NO-GO.**