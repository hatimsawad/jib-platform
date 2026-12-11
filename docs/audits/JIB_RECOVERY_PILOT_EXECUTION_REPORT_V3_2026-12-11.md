# JIB Recovery & Pilot Execution — Report v3
**Date:** 2026-12-11  
**Branch:** `release/jib-pilot`  
**Repository:** `hatimsawad/jib-platform`  
**Latest tested migration commit:** `891e8360206608ef59a07942510aba6da004195c`  
**Report commit:** `505e12e124d9a7214a23ff66710c999ccf1311e8` (documentation-only; tested application/migration commit remains `cdf8c736ba3cd27af6ee231789eac763520e0770`).

## 1. Decision
**Pilot status: NO-GO.** M1 local environment and migration replay are now proven in an ephemeral Supabase Native runtime. A1/A2/A3 security regressions, the 25-case RLS matrix, and 19 M3 assertions pass. M2 is partially closed. No Production schema/data/migration/deployment was changed.

## 2. Live Production counters — read-only SELECT
Project `eqktaqqkyubsiikelagl`:

| Counter | Live value |
|---|---:|
| auth.users | 2 |
| profiles | 2 |
| stores | 1 |
| store_branches | 1 |
| products | 180 |
| courier_profiles | 0 |
| orders | 0 |
| catalog_orders | 0 |
| catalog_order_items | 0 |
| catalog_import_stores | 340 |
| catalog_import_products | 823 |
| product_option_groups | 48 |
| product_options | 288 |
| import products with unverified image rights | 823 |

Production migration history: **79** versions. Branch migration files: **92**. Branch versions absent from Production: **13**. Production versions absent from branch: **0**.

## 3. M1 — local environment and migration replay

### Docker check
The execution container available to this agent returned:
- `docker --version`: `docker: command not found`, exit 127.
- `docker ps`: `docker: command not found`, exit 127.
- `supabase --version`: `supabase: command not found`, exit 127.

This says nothing about Docker installed on the user's personal computer. Instead of stopping, the repository's GitHub Actions runner was used with Supabase CLI **3.6.0**, experimental **Native runtime**, and no Docker/hosted Supabase project.

### Local runtime evidence
Workflow: https://github.com/hatimsawad/jib-platform/actions/runs/48888321915  
Result: **success**, commit `cdf8c736ba3cd27af6ee231789eac763520e0770`.

- `supabase status` exit code: 0.
- Stack: `native`, `Not linked`; no hosted project was targeted.
- PostgreSQL: `running · healthy · eager`.
- PostgreSQL connection succeeded; server version number: `170012` (PostgreSQL 17.0.12).
- REST endpoint: HTTP 200.
- Auth health endpoint: HTTP 200.
- Storage status endpoint: HTTP 200.
- Studio endpoint: HTTP 307 redirect in this run; a prior follow-redirect smoke run returned HTTP 200. This is a reachable Studio web endpoint, not a claim that the service stays permanently running. Native services start on first request.
- The full redacted `supabase status`, generated `config.toml`, start log, DB reset log and migration list are included in the workflow artifact.

### Migration replay
- `supabase db reset`: **success**.
- Terminal line: `Finished supabase db reset on branch release/jib-pilot.`
- Local migration list after reset: **92 versions**.
- Branch migration files: **92**.
- All 92 branch migration versions are present in the Local DB migration history.
- No production migrations were applied.

Full matrix: [JIB_M1_MIGRATION_MATRIX_2026-12-11.md](https://github.com/hatimsawad/jib-platform/blob/release/jib-pilot/docs/audits/JIB_M1_MIGRATION_MATRIX_2026-12-11.md).

The 13 versions absent from Production are the 12 previously restored/local historical files plus the new M3 v0.2 migration. Local replay proves syntax/dependency compatibility in a clean local bootstrap; it does not authorize applying those versions to Production.

### Cloud previews
- Cloudflare Preview succeeded on the tested branch commit:
  - https://release-jib-pilot-jib-platform.hatilswad.workers.dev
  - unique deployment: https://85b58409-jib-platform.hatilswad.workers.dev
- This Preview is deliberately disconnected from a database; it does not prove authentication/order operations.
- The latest inspected Vercel READY Preview was built from commit `95f7813...`, not the tested commit `cdf8c73...`. Current-head Vercel deployment is therefore not proven.
- Neither Preview is connected to the ephemeral Local DB; that DB exists only inside the runner and is not a persistent remote endpoint.

## 4. M2 — repository hygiene and audit

### npm audit
Latest inspected audit artifact from commit `cdf8c73...`:
- 4 moderate, 0 high, 0 critical.
- `@capacitor/assets` direct dependency.
- `css-select`, `css-what`, `node-html-parser` transitive dependencies.
- `fixAvailable: false` for all four.
- No dependency upgrade was made. The audit step is non-blocking in CI, so green CI is not equivalent to zero vulnerabilities.

### Secret history scan
Gitleaks `8.30.1`, full fetched Git history and branch refs:
- `no leaks found`
- exit code 0
- `GITLEAKS_RESULT=CLEAN`
- Workflow: https://github.com/hatimsawad/jib-platform/actions/runs/48887687151

This is a successful Gitleaks scan. It does not prove GitHub's native Secret Scanning setting is enabled.

### Ignore rules
Updated `.gitignore`:
- `.env*`
- exception only for `.env.example`
- `*.key`, `*.pem`, `*.p12`
Commit: `556c9515496c8285df62a705da8ae883cdeb8930`.

### Branch protection and dead code
- `release/jib-pilot` currently reports `protected: false`.
- Repository rulesets endpoint returns an empty list.
- The connected GitHub tool exposes read-only branch/ruleset access; it does not expose an authorized write operation to configure protection. No push-failure test was attempted because protection is not enabled.
- A Git tree scan covered **192 files** and found **2 identical-content migration pairs**:
  - `20261206135503_convert_customer_branch_view_to_invoker.sql` and `20261206135510_convert_customer_branch_view_to_invoker.sql`: both versions are already in Production migration history; **keep both** to preserve the applied migration chain.
  - `20261209110054_expose_approved_branch_coordinates.sql` and `20261209200000_expose_approved_branch_coordinates.sql`: first is in Production history; second is local-only and byte-identical. It is also superseded by later branch-view hardening. **Archive candidate**, but keep in `supabase/migrations` until the migration chain is reconciled and a clean reset is rerun.
- No migration file was deleted. A full unused-export/dead-code analysis is not complete.

## 5. M3 — v0.2 migration and local security tests

Migration: `supabase/migrations/20261211190309_jib_unified_catalog_pricing_orders_v02.sql`.

Tested on Local only. During test-driven review, the migration was corrected to:
1. Guard standalone CHECK/FK constraint creation with catalog existence checks.
2. Keep the GPS-required 7-argument catalog-order RPC available to authenticated users while revoking the old no-GPS 5-argument overload.
3. Revoke direct client execution of non-idempotent `create_order`; client order creation must use `create_order_idempotent`.
4. Correct courier fee tier 3 to 25 DH for distances above 13 km.
5. Preserve existing JIB Manager audit snapshots for branches, imported catalogue, couriers, delivery settings, orders, settlements and courier wallet records when extending the audit function.

### Local test results — all passed on the latest successful Native reset
| Test suite | Result |
|---|---|
| A1 catalogue image-rights projection | PASS |
| A2 customer branch view | PASS |
| A3 legacy no-GPS RPC permissions | PASS |
| JIB v2 security regression suite | PASS |
| RLS role-isolation matrix | **25/25 PASS** |
| M3 v0.2 assertions | **20/20 PASS** |

Workflow: https://github.com/hatimsawad/jib-platform/actions/runs/48887687040

Important limits:
- 25 RLS assertions and 19 M3 assertions are proven; no claim of 93+ total tests.
- The concurrency test for `create_order_idempotent` has not yet been run.
- The full order snapshot behavior has not yet been exercised by an end-to-end order.
- The local database was reset from migrations, but no test customer/merchant/courier/admin seed accounts were created in this run.
- The M3 migration is a one-time migration file; guarded constraint blocks do not make every CREATE TABLE/INDEX/TRIGGER statement in the whole migration replay-idempotent. Both legacy catalog-order RPC overloads and client INSERT/UPDATE/DELETE privileges on `catalog_orders` and `catalog_order_items` are revoked; the tables remain intact/readable under existing read policies.

### Outstanding semantic conflict
Resolved in the latest tested commit: both 5-argument and 7-argument client RPC overloads are revoked, and client DML privileges on `catalog_orders` and `catalog_order_items` are revoked. The tables are retained, not archived or deleted.

## 6. Security P0 — what is proven
- Customer-facing catalogue image projection hides unverified images; A1 passes.
- Customer branch directory security test passes; A2 passes.
- Legacy no-GPS 5-argument catalog-order RPC is not executable by anon/authenticated; A3 passes.
- GPS-required overload is authenticated-only in the current test contract.
- RLS matrix passes 25/25 across anon, customer, merchant, courier and admin contexts.
- Production itself remains unchanged; these tests ran only on the isolated Local database.

## 7. Not yet done
- No persistent cloud test project; Supabase free-project cap prevented creation of `JIB-Pilot-Test`. No other project was paused/deleted and no upgrade was attempted.
- Vercel Preview is not proven on the latest commit and is not connected to Local.
- No full test data seed or E2E order lifecycle.
- No idempotency concurrency test.
- No 3-app APK verification on this current commit.
- No M4 catalog/branch/price/image-rights audit for the 340 stores and 823 imported products.
- No customer interface or Manager dashboard completion audit.
- No dead-code/duplicate cleanup.
- No GitHub branch protection.
- No final pressure test or measured capacity.

## 8. Production safety
Only read-only SELECT queries were run against `eqktaqqkyubsiikelagl` to obtain counters and migration history. No production DDL, DML, migration, deployment, merge to `main`, project deletion/pause, or paid upgrade was performed.

## 9. Current gate
**NO-GO for live pilot.**

M1 Local bootstrap/replay and P0 security regression tests are now proven. Remaining blockers include branch protection, dependency findings, test account seeding, idempotency concurrency, E2E order cycle, catalog rights/pricing verification, complete Customer/Manager UX, Android artifacts, and the `catalog_orders` write-path decision.
