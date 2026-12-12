# JIB customer minimum purchase and UI review — 2026-12-12

## Approved business rule from owner
- Remove the proposed courier outstanding-advance ceiling. No 150 MAD cap or replacement cap is to be introduced.
- Customer minimum product subtotal: **69.00 MAD**.
- Exactly 69.00 MAD is accepted; 68.99 MAD is rejected.
- Delivery fee is excluded from the minimum. Product option/customization charges are included in the product subtotal.
- Apply the rule to both operational orders and catalog purchase requests at the database transaction boundary as well as in the customer UI.
- Do not add a maximum customer basket limit.

## Code findings on release/jib-pilot
1. Operational checkout calls `create_order_idempotent`, which calls the trusted database function `create_order`. A client-only guard is insufficient.
2. The operational order RPC inserts an order row before calculating and updating its final subtotal. A normal immediate CHECK constraint would break this transaction; the proposed migration uses a deferred constraint trigger and checks the final row at commit.
3. The catalog purchase path has a separate `catalog_orders` table and a seven-argument location-required RPC. The older five-argument RPC is revoked. The UI's `submitCatalogOrder` currently displays a temporary-disabled message, so it must not be represented as a live checkout path.
4. Operational checkout and catalog checkout have separate cart state. Both surfaces should display the same minimum clearly, but only the operational checkout currently submits through the active customer UI.
5. The customer UI currently imports the Tajawal font but declares Cairo as its font family. This mismatch is corrected in the UI patch.
6. Homepage order is now direct-orderable stores first, then the broader brand/catalog directory, then the location map. This prioritizes stores that can actually accept operational orders over directory-only entries. Best offers remain hidden until owner-controlled featured offers exist; no fake promotions are shown.
7. Core brand colors are red `#df2535`, green `#13834d`, and white/off-white. Several customer ordering controls use a separate hard-coded green `#155d3b`; normalize those controls to the JIB green token. Add gold only as a subtle accent, not a dominant background.

## Verification required
- Unit tests: 68.99 rejected, 69.00 accepted, 69.01 accepted; invalid subtotals rejected.
- Native Local database replay and negative RPC test must prove a below-minimum order rolls back.
- Existing 77.00 MAD synthetic COD E2E must continue to pass.
- Confirm that both operational and catalog order tables reject below-minimum final subtotals.
- Verify Arabic RTL and French layout at 390×844 and desktop 1440×900. French copy remains incomplete until M5; do not mark it complete from layout-only checks.

## Safety boundary
This branch is based on `release/jib-pilot` and is review-only. No hosted Supabase SQL, production deployment, `main` merge, paid service, or unrelated project is touched.


## CI evidence — 2026-12-12
- Native Local migration replay + security suites + customer/merchant/courier/COD E2E: PASS — https://github.com/hatimsawad/jib-platform/actions/runs/48978434801
- Node unit tests: 109 passed, 0 failed, 0 skipped; Vite build: PASS.
- Playwright workspace smoke: 7 passed.
- Build verification: PASS — https://github.com/hatimsawad/jib-platform/actions/runs/48978478264
- Preview build verification: PASS — https://github.com/hatimsawad/jib-platform/actions/runs/48978478312
- Database boundary evidence from Native Local:
  - operational order: 27.00 MAD rejected; 69.00 MAD accepted;
  - catalog order: 68.99 MAD rejected; 69.00 MAD accepted;
  - successful COD lifecycle continued through courier assignment, delivery and reconciliation.

## Remaining visual verification
The Playwright run is a workspace/navigation smoke test, not a screenshot-based visual regression. Source-level responsive styles and section order were reviewed, but a human phone screenshot review and a separate 1440px visual comparison remain open. French copy/content remains incomplete.
