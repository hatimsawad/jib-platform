# JIB Recovery — M1/M2 Local Native Evidence
**Date:** 2026-12-11  
**Repository:** `hatimsawad/jib-platform`  
**Branch:** `release/jib-pilot`  
**Evidence commit tested:** `4522082e61ef151712da22b6961427a207d5712f`  
**Scope:** JIB local CI/test environment only. No hosted Supabase project or production write was used.

## 1. Executive result
- Supabase hosted `JIB-Pilot-Test` remains blocked by the Free-plan limit (two active projects), despite the $0/month quote. No existing project was paused/deleted and no upgrade was requested.
- The free alternative is now verified: **Supabase Native Runtime** started successfully on an isolated GitHub-hosted Ubuntu runner, without Docker and without linking a hosted project.
- A clean local database reset succeeded and all **91/91** migration files on `release/jib-pilot` were applied in version order.
- Five SQL security suites passed, including a **25/25** cross-role RLS matrix.
- Release remains **NO-GO** because the full customer and operational flows, Dashboard, M3 v0.2, image rights, and final E2E lifecycle are not yet complete.

## 2. Native Local evidence

### Environment
- Supabase CLI: `3.6.0`
- Runtime: `native` (experimental/Public Alpha)
- Runner: GitHub-hosted Ubuntu 24.04
- Docker is not required for this path.
- The local stack printed `Stack is ready`.
- `supabase status` reported the database `running · healthy · eager`; Native auxiliary services are lazy and start on first request.
- A direct `psql` connection succeeded using the PostgreSQL URL discovered dynamically from `supabase status`.

### Local endpoints observed in this runner
- Project, REST, Functions and MCP: `http://127.0.0.1:29595`
- Studio: `http://127.0.0.1:32233`
- Mailpit: `http://127.0.0.1:22749`
- PostgreSQL: `127.0.0.1:28760` (ephemeral password redacted)
- The URLs and credentials are runner-local; they are not reachable from the user's phone or personal PC after the GitHub job ends.

### Migration replay
- Branch SQL files: **91**
- Local applied versions: **91 unique**
- `supabase db reset`: **success**
- `supabase migration list`: **success**
- The three restored historical files and nine later local files all replay successfully in Native. This proves clean-bootstrap compatibility of the branch's current migration sequence; it does not assert that the same 12 are recorded as applied in Production.

### RLS and SQL security suites
| Suite | Result | Scope |
|---|---|---|
| `catalog_image_rights_a1.test.sql` | ✅ | Image rights evidence gate and customer-facing image projection |
| `customer_store_branches_a2.test.sql` | ✅ | SECURITY INVOKER branch view, no public address/coordinates, least-privilege grants |
| `catalog_order_legacy_rpc_a3.test.sql` | ✅ | Legacy no-GPS catalog RPC is not client-executable; GPS-aware RPC grants are retained |
| `jib_v2_security.test.sql` | ✅ | JIB schema, RLS enablement, grants, RPC permissions and admin audit checks |
| `jib_pilot_rls_matrix.test.sql` | ✅ 25/25 | Anon, customer-vs-customer, merchant-vs-merchant, courier-vs-unassigned, KYC isolation, and admin access |

The role matrix creates seven test identities, two stores, two branches, two couriers, and one assigned test order inside a transaction. All fixtures are removed by `ROLLBACK`. Output recorded `RLS_MATRIX_TOTAL=25` and `RLS_MATRIX_PASSED=25`.

`product_image_visual_review_v12.test.sql` is intentionally skipped because its schema is a proposal and is not part of the current migration set. It is not reported as passed.

### Evidence artifact
The downloadable archive contains the generated local config, Native version lock, full redacted `supabase status`, startup log, migration list, reset output, and security test logs. Ephemeral tokens/passwords are redacted.

- GitHub Actions Native run: https://github.com/hatimsawad/jib-platform/actions/runs/48853049463
- Artifact: `jib-supabase-native-local-evidence`
- Local evidence package: `jib-native-local-evidence-2026-12-11.zip` (provided with this report)

## 3. Migration reconciliation

The branch contains 91 files; Production's migration history previously showed 79 applied versions. The missing 12 are now proven to replay on a clean Native database, but their semantic decisions are unchanged:

| File | Decision |
|---|---|
| `20261204180000_branch_hours_management.sql` | Retain as historical-only/duplicate; its schema objects already exist in Production; do not replay there. |
| `20261206143000_convert_customer_branch_view_to_invoker.sql` | Superseded by later view hardening; do not apply independently. |
| `20261206152000_align_el_menzeh_p4014_branch_listings.sql` | Data patch only; no production use without explicit data/merchant approval. |
| `20261208235900_require_customer_gps_for_catalog_orders.sql` | Retain only as replay history; consolidate the GPS-required catalog RPC in the canonical path. |
| `20261209090000_create_catalog_regions.sql` | Local replay succeeds; region availability semantics still require consolidation. |
| `20261209120000_enforce_catalog_region_availability.sql` | Conflicts with later visibility behavior; superseded/merge decision required. |
| `20261209170000_keep_catalog_visible_when_region_closed.sql` | Contradictory assumptions with region creation; redesign before selecting canonical policy. |
| `20261209190000_create_catalog_order_with_location.sql` | Duplicate location-aware RPC evolution; consolidate with the GPS-required path. |
| `20261209200000_expose_approved_branch_coordinates.sql` | Conflicts with later privacy hardening; do not reapply independently. |
| `20261210160000_hide_unverified_catalog_image_urls.sql` | Security-critical candidate; its local test passes. |
| `20261210160100_secure_customer_store_branches_view.sql` | Security-critical candidate; its local test passes. |
| `20261210160200_revoke_legacy_catalog_order_rpc.sql` | Security-critical candidate; its local test passes. |

No file was deleted or archived. No Production migration was run.

## 4. M2 — release hygiene

### Dependency audit
Latest audited build run: https://github.com/hatimsawad/jib-platform/actions/runs/48853049524

- `npm audit`: 4 moderate, 0 high, 0 critical.
- Findings: `@capacitor/assets`, `css-select`, `css-what`, `node-html-parser`.
- `fixAvailable: false` for all four.
- No dependency upgrade was attempted; no safe automatic patch was offered.
- Audit step remains informational/continue-on-error; vulnerabilities are not fixed.

### Secret history
- Gitleaks v8.30.1, SHA-256 verified, scanned **886 commits** and fetched repository refs.
- Result: `no leaks found`, `GITLEAKS_RESULT=CLEAN`.
- Four prior exact findings are allowlisted only by fingerprint and documented in `docs/security/GITLEAKS_TRIAGE_2026-12-11.md`: three are the public Supabase publishable client-key format, one is a product/option identifier in catalogue JSON. No blanket rule or path-wide suppression was added.
- This is a Gitleaks result, not proof that GitHub's native Secret Scanning setting is enabled.

### Repository hygiene and branch protection
- `.gitignore` now ignores `.env`, `.env.*`, `*.key`, `*.pem`, `*.p12`, while retaining `.env.example`.
- GitHub reports `release/jib-pilot` as `protected: false`; repository rulesets were empty. The connected GitHub actions do not expose a supported branch-protection write operation. No protection was enabled.
- Dead-code/duplicate-file inventory remains incomplete; no files were deleted.

## 5. Current CI and Previews
For evidence commit `4522082e61ef151712da22b6961427a207d5712f`:
- Build/tests: success.
- Preview build verification: success.
- Gitleaks: success.
- Cloudflare Preview: success, disconnected UI preview only:
  - https://release-jib-pilot-jib-platform.hatilswad.workers.dev
  - Unique deployment: https://b109792d-jib-platform.hatilswad.workers.dev
- Vercel `jib-platform-web`: recent READY deployments exist, but latest checked deployment was on commit `d12b291...`, not the current head. A Vercel Preview for `4522082` is not proven and branch preview environment variables are empty.

The 105 Node tests and 7 Playwright browser tests validate current workspace/UI smoke paths; they do **not** constitute the real order lifecycle.

## 6. M3 v0.1 static review status
The original proposal remains a draft and is not a migration. Its unresolved design gaps remain:
1. idempotency-safe constraints and indexes;
2. editable effective-dated tariff schedules and audit history;
3. immutable order snapshots for item base price, options, markup, delivery fee, courier fee, and pricing version;
4. server-side brand/product/branch/price resolution and markup precedence;
5. branch/store/brand relational integrity for offers;
6. manager-only RLS/RPCs and audit coverage;
7. licensed Storage image workflow and approval gates;
8. no tested migration to unify catalog request creation with canonical `orders`.

Next M3 work must reuse `private.order_request_keys` and `public.create_order_idempotent`, preserve `orders` as canonical, and keep markup disabled/zero by default. `catalog_orders` remains untouched until the new path is tested and its archival plan separately approved.

## 7. Boundaries respected
- No hosted Supabase test project was created.
- No Supabase project was paused or deleted.
- No paid upgrade or spend.
- No Production SQL write, migration, data change, or deploy.
- No merge into `main`.
- No FILOVO/BLACKNESS access or modification.

## 8. Decision
**NO-GO for Pilot.** M1 local bootstrap and M2 secret-history scanning are substantially verified. M2 still has four moderate dependency findings, no branch protection, no complete dead-code inventory and no proven current-head Vercel Preview. M3 v0.2, Dashboard, image rights, customer app, courier/merchant flows, and a real end-to-end order/cash reconciliation test remain incomplete.
