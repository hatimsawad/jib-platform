# JIB Commercial Readiness — 2026-12-14

## Decision

**NO-GO for commercial production launch.** The current branch is a tested preview / release candidate, not a production release. This report records the live evidence and the blockers that must be closed before a commercial Go decision.

Repository: `hatimsawad/jib-platform`  
Working PR: [#19](https://github.com/hatimsawad/jib-platform/pull/19)  
Branch: `feat/jib-v2-legacy-parity-2026-12-12`  
Verified head at report time: `1e2b30edae47f6b5b2f3a15849bfbba198f9f591`  
Preview: [JIB branch preview](https://feat-jib-v2-legacy-parity-20-aimn.jib-platform.pages.dev)

No production schema, production data, secrets, domain configuration, or payment settings were changed by this work. No changes were made to FILOVO or BLACKNESS.

## Work completed in this verification cycle

- Added a TEST ONLY required modifier group and a +3 MAD modifier to the isolated Native Supabase fixture.
- Extended `scripts/jib-local-e2e.mjs` to assert rejection when the required modifier is missing, rejection when an option belonging to another product is submitted, and correct immutable price/customization snapshots.
- Kept the fixture entirely local; no test products, modifiers, orders, customer accounts, or courier accounts were created in the hosted Production project.
- Verified the branch preview build and the offline workspace browser smoke workflow.
- Ran the Supabase Native Local migration replay, SQL assertions and customer-to-courier-to-COD E2E. Three complete Native Local executions passed on the same tested code SHA: the initial run plus two separately triggered reruns. The two requested repeats both passed, including migration replay, SQL security assertions, and the full customer-to-courier-to-COD E2E with modifier validation.

## E2E evidence

The completed E2E run reported all of the following as PASS:

1. Isolated test brand, store, two branches, five products, role accounts and branch offers seeded.
2. Minimum basket enforcement rejects 68.99 MAD and accepts 69.00 MAD.
3. Missing required customization rejected with `PRODUCT_OPTION_SELECTION_INVALID`.
4. A product option submitted against a different product rejected with `INVALID_PRODUCT_OPTIONS`.
5. A selected +3.00 MAD customization persisted in the immutable order item snapshot.
6. Concurrent idempotent requests produced exactly one order.
7. Server-side delivery quote used the active test tariff, and a later tariff publication did not rewrite the existing order snapshot.
8. Merchant could read and accept its own order; AUTO ASSIGN selected the only eligible online test courier.
9. Courier completed `picked_up → delivered`.
10. COD reconciliation and courier settlement reached their expected terminal states.

These are isolated local tests. They do not prove that a real merchant or courier account is onboarded or that the hosted Production database has the same schema.

## Live Production snapshot

Read-only inspection of Supabase project `eqktaqqkyubsiikelagl` on 2026-12-14 found:

- 1 operational store: approved McDonald's (Rabat).
- 1 operational branch: McDonald's El Menzeh; approved and open, with coordinates present.
- 180 products: 179 approved/available; 1 has no image.
- 0 orders; 0 courier profiles; 1 store membership.
- 340 imported store rows and 823 imported product rows are directory/import data, not 340 approved commercial partners.
- 48 product option groups across 16 products; all 48 groups are inactive. They are not customer-selectable in Production.
- The active customer delivery quote functions returned 12 / 22 / 30 / 50 MAD at the configured straight-line distance boundaries; courier compensation returned 10 / 20 / 25 MAD.
- The legacy scalar `delivery_settings.customer_delivery_fee_mad` remains 0. The customer app obtains the actual distance-based quote through the server RPC; do not mistake the legacy scalar for the active tariff schedule.
- Production does not yet contain the M3 canonical tables `brands`, `brand_products`, `delivery_pricing_versions`, or `purchase_orders`. The M3 schema and tests are present in the branch and were replayed only in isolated Native Local.

## Blocking gates before commercial launch

### Security and Production database
- Supabase Security Advisor reports a critical `security_definer_view` finding on `public.customer_store_branches`. Its current definition exposes branch address and precise latitude/longitude to anonymous readers. The A2 hardening migration exists on the branch and passed Native Local assertions, but has **not** been applied to Production.
- Supabase Auth leaked-password protection is disabled.
- The remaining SECURITY DEFINER RPC grants require a reviewed role/function matrix. Do not bulk-revoke them without validating the admin, order, courier and quote workflows.
- Production still uses the legacy schema. M3 and the courier-purchase model are not live there. Do not run remote migrations or rewrite the migration ledger as part of a preview verification.

### Commercial operations
- One live operational store is insufficient for the intended multi-store Rabat marketplace. Imported listings do not establish merchant partnership or current branch availability.
- There are no live courier profiles and no Production orders. Real merchant/courier onboarding, KYC approval, GPS permissions, background tracking, lost-connection behavior and actual COD handover must be tested in the field.
- Product modifier groups are inactive. In particular, the uploaded McDonald's price sheet labels the listed meal prices as Maxi Best Of; it does not prove that all meal components are selectable at the El Menzeh branch at the proposed prices. Do not activate the draft groups until the branch confirms the exact selections, stock and price differences.
- M2 courier-purchase / purchase-invoice / substitution approval is a design target, not the current live flow. Current live order flow is merchant acceptance followed by automatic courier assignment.
- Customer card payment is not implemented; current order checkout is COD.

### Release and compliance
- The Android workflow currently produces offline/disconnected debug smoke APKs, not signed production APKs. No real-device background GPS/notification/shift test is recorded.
- French localization, backup-restore rehearsal, operational runbook, legal/privacy review, and 100/500/1000-user load tests remain unverified release gates.
- No evidence supports a 10,000-concurrent-user capacity claim.

## Change-control boundary

This branch work is limited to source/tests and preview deployment. Production Supabase migrations, production data mutations, merging to `main`, production deployment, secret/domain changes, paid upgrades and project deletion remain separate owner approval gates. The current broad request to continue development does not replace the specific Production Go/No-Go sign-off recorded by the project's release process.
