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



## 2026-12-07 — Production-schema security regression test

- Executed `supabase/tests/jib_v2_security.test.sql` against the linked JIB Supabase project after aligning two stale courier-heartbeat assertions with the approved operating model.
- Result: passed with no SQL exception. The script runs inside a transaction and ends with `ROLLBACK`; it did not create production business records.
- Corrected expectations: GPS heartbeat is available to an authenticated, KYC-approved courier during the signed-in session; it is not gated by the dispatch-availability flag `is_online`. An unapproved courier is rejected with `COURIER_NOT_APPROVED`.
- Existing 15-second server-side location-history throttle, KYC approval gate, order/COD privilege checks, branch privacy checks, and RLS assertions all passed.
- This is a database security/schema regression check, not a live customer-to-merchant-to-courier delivery test. Live checkout remains disabled until the manager explicitly configures customer delivery fees and a real courier is approved.

- Extended the same rollback-only SQL suite to assert anonymous users can read the customer catalog views but cannot read import source tables, cannot see any `not_public` prices, and cannot call a public catalog-price RPC. Re-ran against the linked database: passed.

## 2026-12-07 — Automatic courier assignment regression coverage

- Extended the rollback-only production-schema security suite to verify the real `private.auto_dispatch_accepted_orders()` implementation, not the older unused city-dispatch helper.
- Asserted that the assignment worker is not executable by anon/authenticated clients, has a fixed search path, requires KYC approval, online state and GPS fresher than 60 seconds, and respects the configured maximum of three active jobs per courier.
- Asserted that merchant acceptance and courier reconnect both trigger the same automatic assignment worker.
- Executed the updated SQL suite against the linked JIB Supabase project: passed; the suite ends in `ROLLBACK` and created no business records.
- This verifies database wiring and eligibility logic, not a real delivery. No approved courier or production order currently exists.

## 2026-12-07 — Final CI verification after auto-assignment assertions

- GitHub Actions run `47727457724` completed successfully on the automatic-assignment test changes.
- Node test suite: 66 passed, 0 failed.
- Vite production build: passed.
- Playwright mobile workspace smoke tests: 7 passed.
- npm audit: 0 info, 0 low, 0 moderate, 0 high, 0 critical findings in the dependency tree at this commit.
- A new Vercel Preview deployment was attempted for the current branch head but was rejected by the Hobby plan daily deployment quota (HTTP 402; retry after 24 hours). No upgrade or payment was made. The existing READY preview is 35 commits behind the current branch head and is not represented as current.

## 2026-12-07 — Android workspace APK verification

- Android workflow run `47714125446` (run #93) on `feat/jib-product-images-watermark` completed successfully for all four workspaces.
- Package IDs verified by CI: `ma.jib.customer`, `ma.jib.merchant`, `ma.jib.courier`, and `ma.jib.manager`.
- All four APKs are debug builds and are installable test artifacts, not Play Store release-signed packages.
- The APK build commit `6709ae9` is an ancestor of the current app branch head. Comparing `6709ae9` to current head showed only documentation and SQL regression-test changes; no app source, Capacitor, native permission, or build configuration files changed after the APK build. Thus the four APKs represent the current app code, though they still require physical-device validation.
- Artifact IDs: Customer `16014558111`; Merchant `16014419292`; Courier `16014303935`; Manager `16014114869`. Artifacts expire 2026-12-20.

## 2026-12-07 — McDonald's owner-file reconciliation

- Retrieved the owner-supplied `produits_photo_prix.pdf` from the Library and inspected all 8 pages, including embedded product photographs and price labels.
- Compared the PDF against the operational McDonald's El Menzeh catalog in Supabase. The live catalog has 113 available products, each with a price and image URL; 109 image URLs use `glovo.dhmedia.io` and 4 use `glovoapp.com`.
- Identified direct price differences in McFizz (+2 MAD), MilkShake (+2 MAD), Eau Sidi Ali (+2 MAD), and McFlurry variants (+2 MAD), plus missing McCafé/breakfast/tea/pastry/smoothie items from the operational catalog. `Maxi Best Of` and `Best Of` were not treated as identical without size confirmation.
- No live product prices, availability flags, images, or product rows were changed. The reconciliation is documented in `docs/MCDONALDS_MENU_RECONCILIATION.md`.
- Direct image URL rendering could not be independently verified through the available browser fetch path; URL presence is not reported as successful image rendering or as proof of image reuse rights.

## 2026-12-07 — Current Vercel preview

- Git-connected Vercel deployment `dpl_42TjJt9ZUJgRzY6hPzxmh7QYUBj4` for `feat/jib-product-images-watermark` reached `READY` at commit `32f7003`.
- Preview URL: `https://jib-platform-cp3u81mfx-hatilswad-7642.vercel.app`.
- External fetch verification returned `login_required`; deployment protection is active. No protection setting was disabled. The latest GitHub commit after the deployment is a QA documentation-only update, so the deployed application code is current.
- An earlier direct Vercel API deployment attempt returned HTTP 402 due to the Hobby quota, but the GitHub-connected deployment subsequently completed successfully. No payment or plan upgrade occurred.

## 2026-12-07 — Dependency audit enforcement

- Updated `.github/workflows/jib-build.yml`: `npm audit --audit-level=high --json` is now a blocking CI step; High/Critical dependency findings fail the build rather than being swallowed by `continue-on-error`.
- Verification on commit `a60b27ff08416f05adf2c50e5c8d5af4c3010960`, workflow run `47816546986`: success.
- Dependency audit: 0 info, 0 low, 0 moderate, 0 high, 0 critical findings.
- Node test suite: 66 passed, 0 failed. Vite production build: passed. Playwright mobile workspace smoke tests: 7 passed.
- The workflow still generates and archives `package-lock.json` per run; a committed lockfile remains a reproducibility improvement to address separately.

## 2026-12-07 — Latest Vercel preview deployment

- Verified deployment `dpl_EQiyznszJoF86gp4Xdis2gymhTWu` for project `jib-platform-web` is `READY` on the current branch head `18a16b6f46010b926b9fcbfea1aaa8a17376cf1d`.
- Preview URL: `https://jib-platform-dmcvx2fjd-hatilswad-7642.vercel.app`.
- External browser fetch returned `login_required`; Vercel deployment protection is enabled. No bypass secret was generated and no protection setting was weakened.
- This confirms deployment readiness, not public customer access or an authenticated end-to-end checkout.

## 2026-12-07 — Image-rights manager wording and refreshed Android packages

- Updated the JIB Manager catalog review row: a database label of `licensed` is now shown as “marked licensed; evidence must be documented”, and `merchant_supplied` as “submitted by merchant; usage rights must be confirmed”. The UI no longer presents either label as automatic proof of rights.
- CI on commit `0e1604283eda99cb7562a72cd7c4371f608e54b4`, run `47817931987`: success; 66/66 Node tests, Vite build passed, 7/7 Playwright mobile workspace tests, npm audit 0 high/critical (and 0 findings total).
- Android workflow run `47817931906` (#95) completed successfully for all four workspaces. Each workspace passed 66 unit tests and APK package identity verification:
  - Customer: `ma.jib.customer`, artifact `16059840471`
  - Merchant: `ma.jib.merchant`, artifact `16057339256`
  - Courier: `ma.jib.courier`, artifact `16058923874`
  - Manager: `ma.jib.manager`, artifact `16058162939`
- These remain Debug APKs. Physical-device GPS and real COD tests are still required.
- Latest Vercel preview for commit `0e1604283eda99cb7562a72cd7c4371f608e54b4` is READY at `https://jib-platform-dpcx2ku1a-hatilswad-7642.vercel.app`; external access returns `login_required`. Protection was not disabled.

## 2026-12-07 — Catalog image-rights correction

- Audit found all 823 imported catalog image rows were labeled `licensed` without a recorded rights-evidence field; 451 image URLs were hosted on Glovo/Yassir domains.
- Corrective data update: reclassified all 823 imported image rows to `original_required`. Original URLs were retained for manager-side review; they are no longer returned by `customer_catalog_products`.
- Post-change verification: 823 rows `original_required`, 823 source URLs retained internally, 0 imported catalog image URLs visible to anonymous customers.
- This is a rights-safety hold, not a deletion. Restore an image to the customer view only after a real merchant-supplied original or verifiable license is obtained.

## 2026-12-07 — Operational product image-rights gate

- Found all 113 live McDonald's operational product images were hosted on Glovo domains (`glovo.dhmedia.io` / `glovoapp.com`).
- Archived all 113 original URLs in `private.product_image_source_archive` (RLS enabled; no client grants) and removed them from customer-visible operational product rows. No product names, prices, store rows, or order records were deleted.
- Added rights metadata fields to `public.products` and a customer-facing filtered view. The app now reads customer products through `customer_store_products`, not the raw table.
- Added manager workflow requiring a new HTTPS image URL and HTTPS rights-evidence URL, a rights type, and an authenticated manager identity before an image can appear.
- Applied the same evidence requirement to imported catalog products. Newly entered imported images default to `original_required`; they are not auto-classified as merchant-supplied.
- Anonymous SQL regression suite passed after these changes. It confirms customer views remain readable, unverified image URLs are hidden, unpublished imported prices stay masked, and raw operational product/import tables remain inaccessible to anon.
- Current live operational catalog still has 113 approved products; image rights review is now pending. No fake evidence or replacement images were created.

## 2026-12-07 — Manager-only image-rights enforcement

- Added a database trigger on live products. Store members can submit an image URL, but cannot self-assign `merchant_supplied` / `licensed`, evidence, verification timestamp, or verifier identity. Only `private.is_admin()` may verify those fields.
- Added database constraints to both live and imported products: non-original image states require an HTTPS image URL, HTTPS rights-evidence URL, verification timestamp, and verifier user ID. The trigger checks verifier identity matches the current authenticated manager.
- Added regression assertions for the private trigger, lack of client EXECUTE grants, and evidence constraint. Full rollback-only SQL security suite passed after the migration.
- Imported catalog image status is no longer auto-marked `merchant_supplied` when an admin manually adds an image URL; it stays `original_required` until explicit review.

## 2026-12-07 — Current CI and Android build artifacts

- Build verification run `47830283140` completed successfully on the image-rights trigger/test changes: 66/66 Node tests, Vite production build, 7/7 Playwright mobile workspace smoke tests, npm audit 0/0/0/0/0 (info/low/moderate/high/critical).
- Android run `47829246103` completed successfully for Customer, Merchant, Courier, and Manager debug APKs; package identities were checked by the workflow. APKs correspond to app source commit `2a16d75e7a29b308bec1eed37f008eb850d61581`; later commits changed database tests, migrations and documentation, not app source.
- APK artifact IDs: Customer `16063412770`, Merchant `16064711771`, Courier `16064836941`, Manager `16064731039`. Artifacts expire after 14 days. They are debug builds, not signed production releases.
- Local combined archive `JIB-Android-Apps.zip` was assembled and verified to contain exactly the four APKs.

## 2026-12-07 — Realtime foreground order alerts and helper permissions

- Added deduplicated foreground alerts for new merchant orders, new manager orders, courier assignment, and customer order-status updates using the existing Supabase Realtime order stream.
- Verified `public.orders` is included in the `supabase_realtime` publication. Existing 15-second refresh remains as a fallback.
- These are in-app alerts while the app is open; they are not Android push notifications while the app is closed. FCM/APNs credentials and a push-delivery service are not configured.
- After granting private schema usage for safe customer views, found default EXECUTE exposure on `private.is_admin()`, `private.is_store_member(uuid)`, and `private.set_updated_at()`. Restricted anonymous execution and revoked client execution of the timestamp trigger helper; authenticated access to RLS helpers remains for policy evaluation.
- Re-ran the rollback-only database security suite successfully. Supabase security advisor now reports no SECURITY DEFINER views; remaining warnings are 20 guarded public RPCs and leaked-password protection disabled on the current Auth plan. Three private RLS/no-policy INFO findings are intentional deny-by-default tables.

## 2026-12-07 — Final public RPC and Realtime alert CI verification

- Security suite now checks globally that no public SECURITY DEFINER function is executable by anon, every authenticated public SECURITY DEFINER RPC pins an empty search_path, and each authenticated RPC binds to admin identity, auth.uid(), or store membership. Rollback-only production-schema run passed.
- Build verification run `47831565552`: success; 66/66 Node tests, Vite production build, 7/7 Playwright workspace smoke tests, npm audit zero findings at all severities.
- Android run `47831204358` is building the four updated workspaces from commit `43c008e7b5423c7103d8ed051e90f7a844815413`, which includes foreground Realtime alerts. Customer and Merchant APK jobs passed; Courier and Manager jobs were still running/queued at the time of this entry.

## 2026-12-07 — Four-role Android debug build complete

- Android workflow `47831204358` completed successfully for all four APK jobs: Customer, Merchant, Courier, and JIB Manager. Source commit `43c008e7b5423c7103d8ed051e90f7a844815413`.
- Artifacts: Customer `16065053057`, Merchant `16064968236`, Courier `16065726008`, Manager `16065681421`; each artifact expires 2026-12-21 UTC.
- Verified downloaded APKs and built a combined archive with exactly four APKs, install instructions and SHA-256 sums: `/mnt/data/JIB-Android-Apps.zip`.
- All four are debug builds. They are not signed production releases and do not imply that real checkout, courier dispatch, or background push has been live-tested.

## 2026-12-07 — Checkout fee gate regression

- Extended the rollback-only SQL security suite to assert the database order RPC rejects checkout unless `delivery_fee_enabled = true`, returns `DELIVERY_PRICING_NOT_CONFIGURED` when disabled, and rejects a stale expected fee.
- Test run against the live schema passed without creating an order.
- CI run `47832252467` completed successfully on commit `d8fed0534580c8807a1645a14fe14c6682acaf3a`: 66/66 Node tests, Vite production build, 7/7 Playwright mobile smoke tests, and npm audit 0 vulnerabilities at all severities.
