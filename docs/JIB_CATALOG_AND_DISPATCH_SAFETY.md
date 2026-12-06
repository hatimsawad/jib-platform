# JIB catalog and dispatch safety

Updated: 2026-12-06

## Imported catalog

Imported store and product records are a browse-only directory until each brand is mapped to a real operational branch with verified address, coordinates, operating hours, menu and merchant-confirmed prices. Public listing prices are reference values, not merchant confirmations. Product photos are not shown until image rights are documented.

The customer UI must not submit imported catalog products as orders. The legacy `create_catalog_order` RPC is revoked because it creates rows that are not connected to `orders`, branch coordinates, delivery fees, courier assignment, COD accounting, or courier tracking.

Operational checkout remains available only through approved operational stores and branches using `create_order_idempotent`.

## Automatic dispatch

Dispatch is triggered server-side:
- When a merchant changes an order to `accepted`.
- When an approved courier becomes online or recovers from a stale GPS heartbeat.

Candidates must be approved, online, in the same city, have a GPS heartbeat newer than 60 seconds, and have fewer than three active deliveries. New deliveries are grouped only when the same-city destinations are within 4 km by straight-line distance. This is a proximity heuristic, not road-network route optimization.

JIB Manager can manually reorder assigned, not-yet-picked-up deliveries using `admin_reorder_courier_order`. It does not manually assign a courier in the normal workflow.

## Safety gates

- No imported catalog order is dispatchable.
- No prices or delivery fees are enabled automatically.
- No real courier accounts or test orders are created by this change.
- Automatic dispatch does nothing until a real approved courier is online and a valid operational order is accepted.
- Native Android background GPS still requires physical-device verification.

## Public catalog view permissions

The public browse-only catalog views use `security_invoker=true` and `security_barrier=true`. Anonymous users receive column-level SELECT only for the fields required by those views and their RLS predicates; table-wide SELECT is not granted. The underlying RLS policies continue to restrict rows to approved, authorized imported listings. This is tracked by `20261206134238_grant_anon_column_read_for_catalog_views.sql`.

## Branch privacy and opening-hours controls

Customer-facing store discovery reads from `public.customer_store_branches`, a security-barrier projection that contains only branch identity, city, availability and opening-hours fields. It deliberately omits street address and coordinates. Anonymous users cannot read `store_branches` directly. Direct authenticated reads are restricted by RLS to administrators, the store's members, and couriers with an assigned order. Administrative schedule changes go through `admin_update_branch_hours`, which requires the admin guard; clients do not receive direct UPDATE privileges on schedule columns.

## Customer branch view execution context

The public branch projection is `SECURITY INVOKER` and `SECURITY BARRIER`, not SECURITY DEFINER. Anonymous read is limited by a dedicated RLS policy and column-level grants that omit street address and coordinates. The customer app uses a separate Supabase client with session persistence disabled for public catalog, branch, and delivery-settings reads; authenticated actions continue through the session-bearing client. This keeps a signed-in customer from inheriting merchant/admin/courier access when loading public branch data.

## Complete public directory (2026-12-06)

The customer browse directory now includes all 291 authorized import records: 236 brand listings and 55 branch listings across Rabat, Salé and Témara. All 291 are approved for import and marked authorized for the JIB catalog. The 55 branch entries remain directory listings, not operational branch records: they have no validated operating hours and routing coordinates in the operational `store_branches` table, so they are displayed without street addresses/coordinates and cannot receive orders. The only operational branch currently registered is McDonald's El Menzeh.

The public product view includes all 676 approved imported product rows. These are public-listing/reference prices, not merchant-confirmed prices; product images are not displayed unless image rights are established. Branch pages reuse the associated brand catalog where the parent brand can be matched; this is for browsing only. The live operational catalog remains separate (113 approved/available products currently).
