# JIB — Product Requirements & Acceptance Baseline

Status: requirements baseline. This document is superseded where it conflicts with the owner's 2026-12-12 release brief. Requirements are not proof of implementation.

## 1. Product identity and boundaries

- Product name: JIB (جيب), a Moroccan delivery platform, launching in Rabat first.
- JIB is independent from BLACKNESS, FILOVO, BLAD, and every other user project. Never share their repositories, databases, credentials, assets, or deployments.
- Current approved customer-facing identity: red + green + white, with only a very subtle gold accent. Older black/white/green exploration is superseded by the later red/green/white direction.
- Exact wording: "Jib وتكايس على jib" and "كل شيأ تحبه في مكان واحد".
- Arabic RTL first, responsive mobile experience; French support is required for the product journey and operational interfaces. English is not a launch requirement.
- Do not make the product look like a cheap street-food template. It should feel like a credible Moroccan delivery platform.
- Rabat is the initial operating city. Expand to other cities only after operational readiness.
- No fabricated merchants, branches, products, prices, ratings, approvals, or order history.

## 2. Application surfaces and access

The user requires customer and manager experiences to be separate, not adjacent role-switch buttons in the customer interface. The complete product has four role workspaces:
1. JIB Customer — consumer ordering experience only.
2. JIB Merchant — merchant store/branch/catalog/order operations.
3. JIB Livreur — courier onboarding, shift, assigned deliveries and wallet.
4. JIB Manager — private management console.

Acceptance:
- Customer entry must not display manager, merchant, or courier navigation.
- Each workspace must have its own entry URL/surface and role-appropriate layout. They may share the existing JIB repository and Supabase project; do not create new projects merely to separate the experiences.
- Deep links must enforce authorization server-side through Supabase RLS/RPC, not just hide buttons.
- An unauthorised user opening a private workspace must see an access-denied/login state, never protected data.
- Manager account is manually provisioned; users cannot self-promote.
- Existing JIB V1 schema/data remains preserved in `legacy_jib_v1`. Do not delete or overwrite it.

## 3. Customer experience

- Browse only approved stores, approved branches that are open, and approved available products.
- Initial categories: restaurants, cafes, groceries, bakeries, pharmacies, retail, and other permitted stores.
- Search, category filters, store details, product details, single-store cart, quantity controls, address, phone, checkout, order history and status tracking.
- Require customer login and valid phone for placing an order.
- Provide secure password recovery and password reset through Supabase Auth; recovery redirects must be allowlisted in Supabase and tested on the deployed customer and manager URLs.
- Require a valid delivery location and a detailed address.
- Show product subtotal, configured customer delivery fee, and total before order confirmation.
- COD is the first payment method. Do not show electronic payment as available until implemented and tested.
- A customer may cancel a courier_purchase order before the purchase has been committed; merchant_accept orders retain cancellation only before merchant acceptance. The server state machine is authoritative.
- Show only authentic merchant/product information approved by JIB Manager. A brand name or branch must not imply partnership or approval unless it is actually authorised.
- Customer app should ultimately support Arabic and French.

## 4. Merchant workspace

- Merchant can submit a store request, create branches, submit products, manage availability/opening state, and process orders for their own approved store only.
- New stores, branches and products are pending until manager review; pending or rejected catalog items are never public.
- Merchant can view and process only orders explicitly marked merchant_accept for their own approved store. They cannot view or accept courier_purchase orders.
- Merchant cannot approve their own store, branch or products, set manager roles, alter order prices/totals, access other merchants' orders, or select/decline couriers.
- Keep membership scoped to the merchant's store(s).

## 5. Courier workspace and dispatch

- Courier applies with legal name, city, vehicle type and KYC document.
- KYC files: private storage only, JPG/PNG/PDF, maximum 5 MB. Only the courier and authorised JIB Manager may access a temporary signed URL.
- Manager approves or rejects courier onboarding.
- Approved courier explicitly starts and stops a shift. Location tracking is active only while on shift and permission is granted; it stops on logout/shift end.
- For courier_purchase, AUTO ASSIGN is attempted atomically when the customer creates the order. For merchant_accept, the existing AUTO ASSIGN after merchant acceptance remains limited to that explicitly configured mode. Courier never accepts or rejects jobs.
- Prevent one courier from receiving conflicting active assignments.
- Courier can see assigned jobs and use only server-authorized state transitions. The courier_purchase flow is documented in `docs/design/JIB_M2_COURIER_PURCHASE_DESIGN_V1.md`; the client cannot update order state directly.
- Courier receives an alert/status warning when location heartbeats are missing for more than 60 seconds. Backend stale/offline logic must be verified.
- Keep courier GPS history for 90 days, then purge automatically. Do not claim background tracking is reliable in a browser/PWA; native Android background location requires a separate implementation and real-device testing.
- Approved physical brand direction: red/green vest, white JIB mark and Moroccan green star, matching helmet and delivery box with reflective strip. This is a design requirement, not evidence that physical equipment has been produced.

## 6. Pricing, COD and settlement rules

- COD first; no electronic payment until a real payment integration is approved and tested.
- Customer delivery fee is distance-based using the user-approved straight-line Haversine bands: up to 5 km = 12 MAD; above 5 through 13 km = 22 MAD; above 13 through 20 km = 30 MAD; above 20 km = 50 MAD. The server quote RPC is authoritative and order creation revalidates the same fee. `delivery_fee_enabled` remains the manager's operational on/off switch; do not accept orders while disabled.
- Courier delivery compensation:
  - up to and including 5 km: 10 MAD;
  - above 5 km and up to and including 13 km: 20 MAD;
  - above 13 km and up to 20 km: 25 MAD;
  - above 20 km: 25 MAD.
- JIB must not deduct COD from courier delivery earnings. Keep delivery earnings, COD collected, and COD remitted as separate ledger entries/balances.
- COD remittance is confirmed by management only after actual cash handover.
- Courier wage/COD reconciliation uses separate immutable ledger entries. Manager records COD handover only after actual cash is received. No merchant commission, merchant payable, merchant wallet or merchant settlement workflow is in scope.
- Do not add courier waiting compensation or responsibility-based cancellation compensation; the user explicitly rejected these in the current model.
- Current distance calculation is a straight-line estimate, not road distance. Do not represent it as road routing or use it for final commercial guarantees until a road-routing source is integrated and tested.

## 7. Manager console

- Review and approve/reject/suspend stores, branches, products, and courier KYC.
- Configure customer delivery fee.
- View and manage orders, purchase invoices/approvals, courier assignment status, COD reconciliation and courier wage/advance ledgers. No merchant finance or merchant payout module.
- See relevant operational status and audit trails without exposing private KYC/GPS/customer details to unauthorised roles.
- Manager-only actions must be protected by database checks/RPCs and RLS, not UI conditions alone.
- The confirmed manager account currently provisioned in Supabase is hatilswad@gmail.com. Never print or expose its password or secrets.

## 8. Catalog and brand onboarding

- JIB is intended to cover restaurants, drinks/cafes, desserts, groceries, breakfast, and other retail categories over time.
- Candidate brands previously named include McDonald's, Paul, Maimouna, KFC, Burger King, Tacos Avenue, Carrefour, Marjane and other relevant Rabat merchants.
- Brand/branch/product onboarding is subject to actual merchant/brand approval and verified current product/price information. Do not fabricate a partnership, scrape private systems, or publish unverified catalogs.
- Do not bulk-import fake or placeholder products to make the app look populated. Manager approval gates public visibility.
- Initial operating catalogue can remain empty until real merchant data is authorised and reviewed.

## 9. Security, privacy and reliability

- Supabase Auth + PostgreSQL + RLS; use least-privilege grants as well as RLS policies.
- No client-side self-assignment of admin/merchant/courier roles.
- Keep all SECURITY DEFINER functions on a pinned/empty search_path, schema-qualify objects, and explicitly restrict EXECUTE grants.
- Order creation and money calculations must be server-side, atomic and based on current approved product prices and configured delivery fee.
- Never expose customer coordinates, courier GPS history, private KYC documents, wallet internals, COD data or settlement details beyond authorised roles.
- Use audit-friendly immutable ledger entries for financial movements; no silent edits to balances.
- Define KYC retention/deletion and privacy notices before commercial launch.
- Test positive and negative RLS cases for anon, customer, unrelated customer, merchant member/non-member, courier and manager.
- Backups and restore procedure must be tested before launch.

## 10. JIB AI Manager (planned, admin-only)

- A future JIB Manager assistant may help administrators draft catalog descriptions, suggest categories and product data, and generate illustrative product imagery from merchant-supplied ingredient/product descriptions.
- Generated images must not misrepresent an actual merchant's product; merchant/manager review is required before publication, and generated/illustrative images must be identified appropriately.
- A future communication assistant may prepare Arabic/French customer or courier messages and call scripts. Sending messages or placing calls requires explicit operational approval, lawful consent, provider verification and delivery logs.
- These are future integrations, not active launch capabilities. Use free/open-source options only unless the user explicitly approves a paid provider. Do not reintroduce the previously rejected low-quality image generation workflow without quality checks.
- The external engineering agents/team are development helpers and must not be embedded into the customer, merchant or courier apps. JIB AI Manager is a separate, optional admin-only product capability.

## 11. Technical and cost constraints

- Preserve the existing JIB repository, Vercel project and Supabase project. No extra repository, branch, Vercel project or Supabase project without explicit approval.
- Free-tier-first. Do not enable paid plans, paid services, paid APIs, or upgrades without explicit approval.
- Existing implementation is React + Vite + Supabase and a PWA. PWA is not an Android APK.
- Do not claim support for 10,000 concurrent users without a measured load test. Capacity target is 10,000 concurrent users, subject to architecture review, quota limits, database tuning and load testing.
- Avoid deployments while the free deployment quota is exhausted. Do not promote an untested preview to production.
- External AI agents/tools are for helping build JIB, not embedded inside the JIB consumer product. Do not insert an AI agent into the app unless the user separately asks.
- AI image generation, automated email/SMS/WhatsApp/calls are not assumed launch features. They remain later integrations requiring provider selection, consent, cost review and explicit approval.
- Current release has no verified push/SMS/WhatsApp notifications, electronic payment, turn-by-turn navigation, native Android app, automated bank transfer, or full dispute/support workflow.

## 12. Release acceptance gates

Do not call JIB commercially ready until all relevant gates pass and evidence is recorded:
1. Separate customer, merchant, courier and manager entry surfaces work on mobile.
2. Each role is tested with separate real accounts; cross-role and cross-user access is denied.
3. Password recovery email, allowlisted redirect, recovery callback and new-password update are tested end-to-end.
3. Merchant request -> manager approval -> branch approval -> product approval -> customer discovery works.
4. Customer checkout -> selected fulfillment mode: courier_purchase is auto-assigned at creation; merchant_accept remains isolated -> delivery works end-to-end.
5. Goods, delivery fee, courier wage, purchase advance, COD collected/deposited and reimbursement reconcile separately for both purchase settlement modes.
6. GPS permission, shift start/stop, heartbeat timeout, reconnect and 90-day retention are tested on real Android devices.
7. KYC upload, private access, signed URLs, approval/rejection and deletion/retention policy are tested.
8. SQL security tests pass, including negative authorization tests; backup restore is proven.
9. Accessibility, Arabic RTL, French UI, responsive layouts and low-end Android performance are tested.
10. Load test is run and reports actual concurrency, latency, error rate and database usage. Do not promise 10,000 concurrent users before this.
11. Production deployment uses the current approved branch and environment variables; preview and production are separately verified.
12. APK/native features are only claimed after building, installing and testing the actual artifact.

## 13. Explicit exclusions / do-not-do list

- Do not mix JIB with FILOVO, BLACKNESS/ZAYRO, or BLAD.
- Do not delete V1 schema or its preserved data.
- Do not create duplicate projects/repos/branches to work around the existing setup.
- Do not add fake merchants/products/prices/reviews/orders.
- Do not add courier waiting or cancellation-responsibility compensation.
- Do not claim PWA GPS continues reliably when Android suspends the browser.
- Do not claim APK, electronic payment, push notifications, WhatsApp/SMS/calls, road routing, or 10,000-user capacity unless implemented and verified.
- Do not upgrade or purchase any service without explicit approval.


## 11. Owner decisions superseding this baseline — 2026-12-12

- `courier_purchase` is the default fulfillment mode; `merchant_accept` remains only where explicitly configured on a brand/store or overridden on a branch.
- Customer fee bands: 12 / 22 / 30 / 50 DH at <=5 / >5–13 / >13–20 / >20 km. Courier wages: 10 / 20 / 25 / 25 DH over the same bands. Straight-line Haversine distance only until a road-routing source is deliberately approved and verified.
- Purchase accounting has independent goods value, customer delivery fee, courier wage, purchase advance, COD collected, COD deposited, and reimbursement ledgers. Test default settlement mode `offset_against_cod`, alternative `separate_reimbursement`; effective-dated settings: 10% price variance and 150 DH outstanding/reserved advance cap.
- `markup_dh` is disabled and zero by default; precedence product > brand_product > brand, never summed.
- No merchant commissions, merchant payables, merchant wallets, merchant settlements or merchant payout controls are to be created or displayed. Courier wage settlements are separate and remain permitted.
- These rules are requirements only until M2/M3 code and Native Local E2E evidence exist.
