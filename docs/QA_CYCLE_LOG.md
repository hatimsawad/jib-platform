# JIB QA cycle record

Date: 2026-12-05  
Branch: `feat/customer-order-experience`  
Pull request: #5 (still Draft; not merged)

## What was actually exercised

These are deterministic scenario batches inside automated tests or read-only SQL checks. They are **not** 3,000 complete end-to-end app-wide audit/fix/retest cycles, and must not be described as such.

| Area | Scenario count | Coverage |
|---|---:|---|
| Manager dashboard invariants | 3,000 | Active order counts, waiting courier counts, COD sums, online courier freshness, overdue merchant/courier assignment alerts |
| Manager courier disconnect alerts | 3,000 | Assigned/picked-up orders with fresh, stale, offline, and unapproved courier states |
| Cart restoration | 3,000 | Stored cart validation, quantity/price/option bounds, cross-store isolation, malformed storage |
| Branch availability | 3,000 | Approved/open state, weekly schedules, overrides, overnight windows, Casablanca timezone |
| Duplicate submit guard | 3,000 | Concurrent same-session submissions resolve through one in-flight operation |
| Checkout idempotency key | 3,000 | Same payload reuses a persisted UUID; changed payload gets a new key |
| Courier pay bands | 3,000 | Distances from 0.01 to 30.00 km; zero mismatches against 10/20/25 MAD bands |

## Verified results

- Supabase security SQL test executed in a transaction and rolled back successfully after the idempotency, courier-offline guard, and pay-band assertions were added.
- Database privilege check: anonymous cannot call the idempotent order RPC or courier online toggle; authenticated can call the approved RPCs; the legacy non-idempotent order RPC is not executable by authenticated users.
- The order idempotency table is not readable by anon/authenticated roles.
- The 3,000-distance SQL batch returned 3,000 scenarios and 0 mismatches.
- GitHub Actions run `47515560292` completed successfully for the 3,000-scenario test set before the Manager APK workspace was added.
- GitHub Actions run `47514855400` successfully built and package-verified Customer, Merchant, and Courier debug APKs. The subsequent workflow was expanded to include a separate Manager APK and is being re-run.

## Still not verified end-to-end

- No real customer order was placed. Customer delivery fees remain disabled, so production checkout is intentionally blocked.
- The live database currently has no active order or approved/online courier to exercise a real dispatch and delivery.
- The attempted temporary real-order transaction was blocked by the database safety gate; no fake auth user or business rows were created.
- Android background tracking has been compiled into APKs, but has not yet been physically tested on a phone with screen locked, app swiped away, GPS permission denied/granted, network loss, and logout.
- Vercel has not produced a fresh deployment for the latest commits because the project hit its build-rate limit. No plan upgrade or repeated deployment attempts were made.
- Remote/local Supabase migration history still has documented drift in `DATABASE_MIGRATION_DRIFT.md`; no automatic repair or destructive reset was performed.

## Release decision

JIB is **not yet ready for public launch**. The next meaningful acceptance gate is a physical Android test and a real order flow after an approved branch is open and the customer delivery fee is explicitly configured.


## Verification update — 2026-12-05 17:30 UTC

### Changes applied during the follow-up audit
- Supabase migration `20261205171816_jib_native_location_idempotency_and_default_privileges`: idempotent native location event ingestion; private replay keys with RLS and no client grants; 90-day purge extended to those keys; default Data API grants for new PostgreSQL-owned public objects revoked.
- Supabase migration `20261205172746_jib_clamp_future_courier_location_timestamps`: device capture time remains in the history record, while live presence and live-order timestamps are clamped to server time.
- Edge Function `courier-location` deployed as version 3 with JWT verification enabled; current code routes native timestamped events through the idempotent RPC and keeps the legacy heartbeat path for clients that do not provide a native timestamp.
- Android Capacitor setup enables the SQLite-backed Capgo location log and runs `npx cap sync android` before each APK build. Failed entries are replayed with their original timestamp; account ownership is checked before replay.
- GitHub build verification passed 52 unit tests, Vite build and 6/6 Playwright smoke tests.
- Android workflow run `47547383475` built and package-verified Customer, Merchant, Courier and Manager debug APKs successfully.

### Remaining acceptance gaps
- No physical Android test has yet verified GPS continuity with the screen locked, app swiped from recents, network outage/recovery, permission denial/grant and account switching.
- No real order has been placed. The single existing branch remains administratively closed; delivery fee remains disabled and there are no approved couriers.
- No load test for 10,000 concurrent users has been performed. Deterministic scenario batches are not 10,000 complete end-to-end audit cycles.
- No production deployment or PR merge has been performed. The latest web preview is not a fresh deployment of this branch head.



## 2026-12-07 — approved distance-based customer delivery fees

- Recovered the user's explicit 2026-12-06 approval: customer fee tiers are 12/22/30/50 MAD at straight-line distances up to 5 km, above 5–13 km, above 13–20 km, and above 20 km.
- Kept courier compensation separate at 10/20/25 MAD; no courier-pay rule was changed.
- Added unit tests first. The initial CI run failed as expected because `getCustomerDeliveryFee` was not yet implemented (red phase).
- Implemented `getCustomerDeliveryFee`, strict invalid-distance rejection, and independent customer/courier fee tests.
- Replaced the manager's fixed-fee input with the approved tariff display and enable/disable switch.
- Customer checkout now requests `get_delivery_quote` from Supabase using the selected branch and drop-off coordinates; order creation revalidates the fee server-side.
- Applied remote migration `20261207204314_approved_customer_distance_delivery_fees`; the live `delivery_fee_enabled` switch intentionally remains false until the matching frontend is deployed and verified.
- Verification on source commit `fd272115571f4ca3534ec27ed55f174b44324827`: **67/67 unit tests passed**, **7/7 Playwright workspace smoke tests passed**, **0 npm audit vulnerabilities**, Vite build successful.
- Android workflow run `47914395020`: all four Debug APK artifacts built and package IDs verified (Customer, Merchant, Courier, Manager). These are Debug test builds, not signed production releases.
- No orders, courier profiles, merchant settlements, or customer accounts were fabricated for testing.

- The current JIB web preview for the distance-quote frontend is READY. After that preview was available, enabled `delivery_fee_enabled` on the linked JIB database as explicitly requested.
- Live RPC smoke test at the approved McDonald's El Menzeh branch coordinates returned 0.00 km, customer fee 12 MAD, and courier compensation 10 MAD. The database order RPC independently recomputes the customer fee and validates the client's quoted amount.
- Corrected the Debug APK workflow's stale authentication redirect origin (the previous Vercel preview returned 404) to the current JIB preview. Workflow run `47916279674` completed successfully and rebuilt all four Debug APKs with the corrected callback origin; this preview origin is temporary and must be replaced with the public production domain for Release builds.
- The live database currently has zero approved courier profiles and zero orders. No end-to-end delivery order has been fabricated; auto-dispatch is implemented but cannot assign until a courier is approved and online.


## 2026-12-08 — shift-scoped GPS, imported image rights, and current release check

### Changes applied
- Frontend courier tracking now requires an approved courier and an active `is_online` shift. It stops web/native tracking and native log replay when the shift ends; UI copy was corrected to match that behavior.
- Additive Supabase migration `20261208112141_enforce_shift_scoped_courier_location` now makes both `courier_heartbeat` and `courier_ingest_location` reject off-shift points with `COURIER_NOT_ONLINE`.
- Additive Supabase migration `20261208112002_admin_verify_catalog_import_image_rights` adds an authenticated, manager-only SECURITY INVOKER operation to record separate written permission evidence for imported catalogue imagery. Imported product URLs alone are not permission.
- JIB Manager now has a review control for the image permission evidence and a counter for images awaiting verification. New manual catalogue items do not become `merchant_supplied` just because an image URL was entered.
- Imported directory ordering language was corrected: a directory listing/product approval never makes an imported record orderable. Operational checkout remains restricted to approved operational branches and their live products.
- The two new local migration filenames were reconciled to the actual remote versions. No migration was reapplied during filename correction.

### Verification evidence
- GitHub Actions run `48049349113`, source head `9dbdea4d28e95ed1c85612160d09d668d16f0ef5`: **69/69 unit tests passed**, Vite build passed, **7/7 Playwright smoke tests passed**, and npm audit reported **0 vulnerabilities**. The run completed successfully.
- The full SQL file `supabase/tests/jib_v2_security.test.sql` executed successfully against the linked JIB Supabase project after updating its assertions for shift-only GPS and the guarded public delivery quote. The test script ends in `ROLLBACK`; no business rows were created.
- Live RPC definitions now require `is_approved = true` and `is_online = true` for heartbeat/native location ingestion.
- Live image-rights RPC is SECURITY INVOKER, authenticated EXECUTE is granted, anon EXECUTE is denied, and it verifies manager status before any update.
- Current live snapshot: 340 directory stores, 823 imported products, 0 imported product images exposed to customers pending written reuse permission; 1 approved operational McDonald's El Menzeh branch, 179 approved/available products, delivery-fee switch enabled, 0 orders, and 0 approved couriers.
- Current branch Preview was READY at commit `9dbdea4d28e95ed1c85612160d09d668d16f0ef5`. Production remains on the older `main` deployment and has not been replaced.
- Android workflow run `48049339757`: Customer Debug APK build completed and its job succeeded; Merchant was still building and Courier/Manager were queued at the last observation. Do not mark all four Android workspaces built until the full run completes and each artifact is verified.

### Remaining launch gates
- Physical Android testing is still required for screen lock, app removal from recents, GPS permission denial/grant, network loss/recovery, shift end, and account switching.
- No courier profile is approved and no operational order exists; a real merchant-to-courier COD order cycle remains untested. Do not create fake accounts/orders to close this gate.
- No measured load test has verified the 10,000-concurrent-user target.
- French language coverage, push notifications, SMS/WhatsApp/calls, electronic payment, road routing, merchant financial settlement, KYC retention/deletion policy, backups/restore, and support/dispute workflows still require implementation or evidence before commercial launch.
- PR #5 remains open against `jib-v2-clean`; no merge or Production deployment has been performed.


## 2026-12-08 — private manager audit log

- Applied migration `20261208113055_jib_manager_audit_log` and tracked its exact versioned SQL file in the branch.
- Ten trigger sets capture manager-only changes across stores, branches, operational/imported products, courier profiles, delivery settings, orders, courier settlements, and courier wallet ledger actions. Non-manager/system mutations are skipped.
- Audit data is stored in `private.jib_admin_audit_events` with RLS enabled and no direct client read/write grants. Manager reads use `public.admin_list_audit_events(100)`, a SECURITY DEFINER RPC guarded by `private.is_admin()`; anon execution is denied.
- Audit JSON is an allowlist: it omits customer phone, delivery address, customer/courier coordinates, and KYC document paths. Manager UI shows safe before/after fields, action, entity, timestamp, and actor ID prefix.
- The security test simulated the provisioned manager, changed the delivery-fee switch inside a transaction, confirmed the audit event through the manager RPC, and then rolled back. Live setting remains enabled and retained audit count is 0 after rollback.
- Latest web CI run `48050933428`, head `ea038ae7507ffb8aefa0304ff8544bf1e0cee03e`: **71/71 unit tests passed**, **7/7 Playwright smoke tests passed**, Vite build passed, **0 npm audit vulnerabilities**.
- Android workflow run `48050920254` is queued at last observation. A prior run built Customer, Merchant, and Courier Debug APKs successfully; Manager had not yet completed in that run.


## 2026-12-08 — Supabase Security / Performance Advisor review

### Current advisor findings (linked JIB project)
- Security and performance checks completed; Health category returned no findings.
- One Auth warning: `auth_leaked_password_protection` is disabled. Supabase documents HaveIBeenPwned leaked-password protection as available on Pro and above. No paid plan upgrade or Auth configuration change was made. Resolve by enabling it in the project's Auth password-security settings only if the current subscription includes the feature; otherwise keep it as an explicit launch limitation rather than upgrading automatically.
- One anonymous SECURITY DEFINER warning is the public `get_delivery_quote` RPC. It is intentionally callable before login so a customer can see the quote; it is constrained to approved/open branches, checks `delivery_fee_enabled`, returns only branch ID, straight-line distance, customer fee and courier fee, and does not reveal branch address/coordinates. The SQL security test checks this exact intended exposure.
- 22 authenticated SECURITY DEFINER RPC warnings are generic linter alerts for manager, merchant, customer, and courier actions. The existing security suite asserts fixed/empty search paths, admin checks on `admin_*` functions, authenticated-identity checks on non-admin functions, and negative role checks. Do not blanket-revoke these RPCs: that would break the product. Any individual warning must be reviewed against the function's guard and row ownership rules.
- Four `private` tables report RLS enabled with no policies: `courier_location_event_keys`, `jib_admin_audit_events`, `order_request_keys`, and `product_image_source_archive`. They are intentionally default-deny: clients have no direct grants; approved application code accesses the required private data through guarded functions/triggers.
- Five multiple-permissive-policy warnings and four unindexed-FK warnings are in `legacy_jib_v1`, which is explicitly preserved and not used by JIB V2. No changes were made to that legacy schema.
- 25 indexes are reported unused. The live database has no operational orders and no approved couriers, so these indexes have not yet received representative traffic. Do not delete them before workload/load testing.

Remediation references:
- Supabase password security: https://supabase.com/docs/guides/auth/password-security
- Supabase production checklist: https://supabase.com/docs/guides/security/production-checklist
- SECURITY DEFINER linter: https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable
