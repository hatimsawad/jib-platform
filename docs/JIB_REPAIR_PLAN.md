# JIB — Ordered Repair Plan

Updated: 2026-12-03
Scope: the existing \`hatimsawad/jib-platform\` repository, branch \`jib-v2-clean\`, existing Vercel project and existing Supabase project only.

This plan is an execution checklist. A requirement is not considered complete merely because it is documented; each phase needs its stated evidence.

## Guardrails

- Do not create another repository, branch, Vercel project, Supabase project, or paid service.
- Do not alter FILOVO, BLACKNESS/ZAYRO, BLAD, or their data, credentials, assets, or deployments.
- Preserve the existing \`legacy_jib_v1\` schema and all current JIB data.
- Do not seed fake stores, branches, products, prices, ratings, or orders.
- Do not deploy to Production until all mandatory release gates pass.

## Audit findings before this repair

1. The application already had route-based screens for \`/\`, \`/manager\`, \`/merchant\`, and \`/courier\`, and the role-switch component was not rendered.
2. However, the route role was still held in mutable React state; the merchant request flow changed that state instead of entering the merchant URL. The shared brand control also navigated every workspace back to the customer route.
3. The role list and role-switch CSS remained as dead code, which made the separation harder to reason about and maintain.
4. The repository had a build workflow but no focused automated tests for workspace route resolution.
5. Database schema/RLS assertions exist in \`supabase/tests/jib_v2_security.test.sql\`, but they are not a substitute for live positive and negative tests with separate customer, merchant, courier, and manager accounts.

## Phase 1 — Separate the four application entry surfaces

Status: route implementation and CI checks passed; direct deployed Preview verification pending.

- [x] Fix workspace identity from the URL, not mutable UI role state.
- [x] Remove obsolete role-list state and role-switch styling.
- [x] Remove the shared brand's cross-workspace navigation action.
- [x] After a merchant submits a store request, navigate to \`/merchant\` rather than changing an in-memory role.
- [x] Centralize route resolution in \`src/lib/workspaces.js\`.
- [x] Add Node built-in tests for all four routes, trailing slashes, and unknown paths.
- [ ] Run \`npm run check\` (route tests + production build) in GitHub Actions and inspect the result.
- [ ] Verify direct navigation and refresh on all four routes in a deployed Preview.

Acceptance: the customer surface at \`/\` contains no manager/merchant/courier switch; each operational URL loads its own workspace; a user cannot change workspace by editing client-side role state.

## Phase 2 — Authentication and authorization boundaries

- [x] Confirm manager data loaders run only after the authenticated user is verified as a provisioned manager (`role === manager` and `isAdmin` gate).
- [x] Verify all seven `admin_*` SECURITY DEFINER RPCs contain `private.is_admin()` and are not executable by `anon`; authenticated execution is retained intentionally behind the guard.
- [ ] Verify every manager RPC and table operation rejects customer, merchant, courier, and anonymous users with separate real accounts.
- [ ] Verify merchant access is limited to the merchant's own store memberships and orders.
- [x] Confirm RLS scopes courier wallet, KYC profile, GPS history, and assigned orders to the courier or manager.
- [x] Add server-side approval guard to courier order transitions and a 15-second GPS event-log throttle; migration `20261203152451` is applied and its function definitions/grants were queried.
- [x] Make courier online/offline transitions row-locked and idempotent; repeated online calls now fail rather than flooding the GPS event log. Migration `20261203153129` is applied.
- [x] Execute the expanded `supabase/tests/jib_v2_security.test.sql` against the live JIB database after each security change; it completed without SQL errors.
- [ ] Enable Supabase leaked-password protection; the current Security Advisor still reports it disabled.
- [ ] Test customer order history and cancellation against a second customer's records.
- [x] Run transaction-rolled-back negative tests under an authenticated non-manager JWT identity: manager review, courier order transition, courier heartbeat, merchant acceptance, customer cancellation, and manager-membership RLS were denied as expected.
- [ ] Complete positive and cross-user denial tests with separate real customer, merchant, courier, and manager accounts; the live database currently has no stores, branches, products, orders, or courier applications.
- [x] Route password-recovery links back to the originating workspace (`/`, `/manager`, `/merchant`, or `/courier`) and document the exact Supabase Redirect URL paths.
- [ ] Verify the Supabase Auth Redirect URL allowlist and the full email-to-password-reset flow on Preview.

Acceptance: separate real test accounts prove allowed access and cross-role/cross-user denial. No test account is to be promoted or populated with fabricated commercial data.

## Phase 3 — Merchant onboarding and approved catalogue

- [x] Improve manager review queues to display store phone/description and branch address/city plus the related store/product context.
- [ ] Verify store request → manager review → branch review → product review end-to-end with a real merchant account.
- [ ] Verify pending/rejected stores, branches, and products never appear in customer queries.
- [x] Verify column grants prevent merchants from changing product/branch approval status or store ownership; store membership writes are not granted to clients. The expanded SQL assertion script passed.
- [x] Verify new store requests invoke the `stores_add_owner` trigger so the requesting merchant appears in their own merchant workspace.
- [x] Require the parent store to be approved before merchant product/branch inserts or edits; enforced by RLS and mirrored in the merchant UI. Migration `20261203180342` is applied and the live policies were queried.
- [x] Add merchant controls to pause/resume approved products; server-side update policy requires an approved parent store.
- [x] Validate merchant product names/prices and branch names/addresses/cities/coordinates in the UI before sending; database constraints remain authoritative.
- [x] Refresh merchant store approval and courier KYC approval state every 15 seconds so manager decisions appear without a manual sign-out.
- [ ] Verify merchant product/branch edits remain limited to the intended fields and own store membership with separate real merchant accounts.
- [ ] Verify only genuine, authorised merchant information is published.

Acceptance: one genuinely authorised test merchant can complete the full approval flow without exposing unapproved catalogue items.

## Phase 4 — Customer checkout, dispatch, and COD

- [x] Add a customer self-service phone completion form for existing accounts missing a valid contact number; phone validation is unit-tested. The order RPC continues to enforce the required phone server-side.
- [ ] Verify customer phone, detailed address, GPS location, open approved branch, and explicit delivery fee are required end-to-end.
- [ ] Verify server-side order creation recalculates prices and totals atomically.
- [ ] Verify courier_purchase auto-assigns at customer order creation; retain merchant_accept only on explicitly configured branches; couriers have no accept/reject control.
- [ ] Verify one courier cannot receive conflicting active assignments.
- [ ] Verify pickup → delivery transitions and customer order tracking.
- [ ] Reconcile goods, delivery fee, courier wage, purchase advance, COD collected/deposited and reimbursement separately; verify customer fees 12/22/30/50 DH and courier wages 10/20/25/25 DH.

Acceptance: Native Local E2E creates one courier_purchase order, auto-assigns once, records invoice/approval and reconciles every courier purchase/COD/wage ledger for both settlement modes. No merchant finance ledger is built. No electronic payment is shown as available.

## Phase 5 — Courier GPS, KYC, and privacy

- [x] Verify the KYC bucket is private, capped at 5 MB, and restricted to JPG/PNG/PDF; storage policies scope upload/delete to the owner and reads to the owner or manager. Live configuration was queried and the SQL assertion now checks MIME restrictions.
- [ ] Verify live upload/read/reject flows with separate real courier and manager accounts, including signed-link expiry.
- [x] Verify server-side shift transitions are locked/idempotent and GPS heartbeat is approved/online-only and throttled.
- [ ] Verify shift start/stop and GPS heartbeat behavior on a real Android device.
- [ ] Verify stale/offline handling after 60 seconds and recovery after reconnection.
- [ ] Verify 90-day GPS retention and automatic purge.
- [ ] Confirm browser/PWA background tracking limitations are clearly disclosed; do not claim native background tracking.

Acceptance: real-device evidence and database checks are recorded. No KYC/GPS data is exposed to other roles.

## Phase 6 — Product quality and operational readiness

- [ ] Complete Arabic RTL and French translations across all four workspaces.
- [ ] Check mobile layout, accessibility, form validation, empty/error/loading states, and low-end Android performance.
- [ ] Verify backup and restore procedure.
- [ ] Run a measured load test and record concurrency, latency, errors, and database use; do not claim 10,000 concurrent users before evidence.
- [ ] Document support, privacy, retention, and operational procedures.

## Phase 7 — Release gates

- [ ] Preview deployment succeeds on the existing Vercel project.
- [ ] Four workspaces, authentication, role isolation, and direct-route refresh pass.
- [ ] End-to-end customer → courier_purchase → delivery → COD/advance/wage reconciliation tests pass; merchant_accept gets its own isolated regression.
- [ ] Security and privacy checks pass.
- [ ] Production deployment is approved only after Preview evidence is reviewed and Vercel quota is available.

## Unresolved commercial release decision

- The current schema does not yet implement the proposed courier_purchase workflow, purchase invoice approvals, purchase advance reservation/settlement or separate accounting ledgers. These are M2 requirements and remain unimplemented until the M2 migration is reviewed and Native Local E2E passes.
- No merchant commission, merchant payable, merchant wallet, merchant settlement or merchant payout workflow is part of the current approved scope.

## Current known advisory findings

- Latest Supabase Security Advisor check (2026-12-03 18:07 UTC) still reports leaked-password protection disabled. This remains an outstanding Auth setting; no supported in-chat Auth configuration action was available, so it has not been silently changed.
- Latest Security Advisor reports 16 authenticated-callable SECURITY DEFINER functions in public. These are intentional RPC endpoints used by the app; anonymous execution is false, and their bodies contain user/role/ownership checks. Do not revoke authenticated execution blindly because that would break the workflows. Continue function-by-function authorization tests.
- Latest Performance Advisor findings concern the preserved `legacy_jib_v1` schema (unindexed foreign keys and multiple permissive policies) plus unused-index notices on the still-empty V2 tables. Do not modify the preserved legacy schema or remove pre-launch indexes based only on an empty-data snapshot.
- Performance warnings currently point to permissive policies and unindexed foreign keys in legacy_jib_v1; that preserved schema is out of scope and must not be altered.
- Unused-index notices include new JIB indexes on tables with no live catalog/order/courier data yet. Do not remove indexes based only on this pre-launch usage snapshot.
- Supabase Health checks returned no current issues.
- The latest Vercel check on the current branch still reports `build-rate-limit`; Preview deployment is blocked by the existing free build quota. No deployment was attempted by this repair.
- The live JIB catalog and operations tables currently contain zero stores, branches, products, orders, and courier applications. End-to-end order tests are therefore blocked until real, authorised merchant/courier onboarding exists; no fake data was inserted.

## Current verification record

| Check | State |
|---|---|
| Existing repository/branch only | Confirmed |
| Existing Supabase/Vercel project preserved | No changes made in this repair |
| Four route identities fixed by URL | Implemented and covered by 4 passing tests |
| Obsolete role-switch state/styles removed | Implemented |
| Merchant onboarding redirects to merchant URL | Implemented |
| Workspace route, recovery-route, merchant approval-gate, and contact-phone validation tests | 7/7 passed in GitHub Actions run #79 (commit `659e7a9348fb1feef3a3d50eb232b623f3e1f2b2`) |
| Production build | Passed in GitHub Actions run #79 (Vite transformed 60 modules; build completed) |
| Live schema/RLS/function assertions | Passed, including simulated non-manager denial, merchant self-approval grant assertions, store-owner trigger, courier approval/status guard, GPS throttle, idempotent shift transition, and approved-store gating for merchant catalogue writes; separate real-account tests pending |
| Merchant catalogue approval gate | Migration `20261203180342` applied; live INSERT/UPDATE policies confirmed; full SQL security test script re-ran without SQL errors; UI gate added and a unit test added |
| Customer phone completion | Self-service form added for accounts with missing/invalid phone; helper and tests included in passing CI run #79 |
| Merchant catalogue operations | Add-product/branch forms gated until store approval; product pause/resume control added; approval state refreshes automatically; manager review queues now include merchant verification context |
| End-to-end order and COD | Pending; no approved couriers or live catalog data to exercise the flow |
| Preview deployment | Pending; do not use the older Preview as evidence for these commits |


## تنفيذ ومطابقة الحالة — 2026-12-08

- فرع متابعة العمل: `feat/customer-order-experience`؛ PR #5 يستهدف `jib-v2-clean`، بينما نشر Production ما زال على `main` ولم يتغير.
- اختبارات الويب على commit `ea038ae7507ffb8aefa0304ff8544bf1e0cee03e`: 71/71 unit tests، 7/7 Playwright، Vite build ناجح، و0 npm audit vulnerabilities.
- أُصلح تتبع GPS ليعمل فقط أثناء وردية مندوب معتمد؛ migration `20261208112141_enforce_shift_scoped_courier_location` طُبق على قاعدة JIB واختبار SQL الأمني الكامل اجتاز.
- أُضيفت مراجعة حقوق الصور المستوردة إلى JIB Manager، مع migration `20261208112002_admin_verify_catalog_import_image_rights`. لا تُعرض صور المنتجات المستوردة ما لم يسجل المدير دليلاً مكتوباً منفصلاً.
- حالة قاعدة البيانات: 340 متجر دليل، 823 منتج دليل، 0 صورة مستوردة مكشوفة، 1 فرع McDonald's El Menzeh approved/open، 179 منتجاً تشغيلياً، رسوم التوصيل مفعّلة، 0 طلبات، 0 مندوبين معتمدين.
- تمت مطابقة اسمي ملفي الترحيل المحليين مع أرقام Supabase الفعلية. ما زالت هناك 28 ترحيلاً remote-only وثلاثة ملفات local-only واسم واحد مختلف؛ يمنع `db push` أو migration repair أو reset حتى اكتمال استرجاع ومراجعة سجلها.

### ما لم يُغلق بعد

- اختبار GPS على هاتف Android فعلي واختبار install/refresh لكل مساحة.
- اكتمال بناء/التحقق من حزم APK الأربع في آخر تشغيل Android، ثم تثبيتها واختبارها على أجهزة فعلية.
- إنشاء حسابات حقيقية منفصلة للزبون والتاجر والمندوب والمدير وتجربة طلب COD حقيقي بعد استكمال الموافقات اللازمة. لا تُصنع حسابات أو طلبات وهمية.
- تنفيذ courier_purchase ودفاتر الشراء والسلفة والفاتورة والموافقة وCOD والأجرة، سياسة KYC والحذف، النسخ الاحتياطي والاستعادة، الفرنسية، الإشعارات، الدفع الإلكتروني، قياس الحمل، واختبارات الوصول الإيجابية/السلبية بحسابات حقيقية.

لا يُعد إغلاق اختبارات الوحدة أو جاهزية Preview بديلاً عن هذه البوابات، ولا يُنشر Production قبل استيفائها.


- أضيف سجل إداري خاص بترحيل `20261208113055_jib_manager_audit_log`. القراءة محصورة في مدير JIB، وجرى اختبار الرفض لغير المدير مع اختبار كتابة إدارية داخل معاملة تُلغى بالكامل. واجهة JIB Manager تعرض الأحداث المنقحة من البيانات الحساسة.


## Supabase Advisor review — 2026-12-08

- Health: no current advisor findings.
- Open Auth warning: leaked-password protection disabled. Supabase documents this feature for Pro and above. No plan upgrade or Auth mutation was made; treat it as a launch gate unless the existing subscription allows enabling it.
- The single anonymous SECURITY DEFINER warning is the designed public `get_delivery_quote` RPC; its output is minimal and branch/opening/fee gated.
- The 22 authenticated SECURITY DEFINER warnings concern intended role RPCs; they were not blanket-revoked because doing so would break order flow. Security suite checks their search_path and authentication/administrator guards.
- Private no-policy RLS findings are default-deny and have no client table grants. Legacy V1 policy/FK warnings remain isolated in `legacy_jib_v1`; 25 unused indexes need production traffic before optimization.


## Owner scope update — 2026-12-12

The current release brief supersedes older merchant-settlement language in this repair plan. Do not add merchant commission or merchant payout/settlement tables, UI, RPCs, or documentation. See `docs/design/JIB_M2_COURIER_PURCHASE_DESIGN_V1.md` for the new courier purchase workflow.
