# JIB catalog and dispatch safety

Updated: 2026-12-08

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

## Public directory and operational snapshot (2026-12-06)

The customer browse view currently contains 340 approved-for-import directory records: 290 marked `authorized` and 50 marked `unverified`. Of these, 302 are `verified_listing` records (272 authorized, 30 unverified) and 38 are `brand_list_only` records (18 authorized, 20 unverified). The UI labels partnership and branch-verification status separately; these records are browse-only and do not create operational branches.

The public product view contains 823 approved imported products: 820 `public_listing` price records and 3 `not_public` records. The view masks both price fields for `not_public` products. All 823 imported rows currently have an image URL, but all remain `original_required`, have no permission evidence, and are returned with `image_url = NULL` by the customer view until JIB Manager records an explicit written image-reuse permission. The current customer view exposes 0 imported product images.

The live operational catalog is separate: 1 approved store (McDonald's), 1 approved branch (McDonald's El Menzeh), and 179 approved/available operational products. The branch is administratively enabled and its current opening-hours function reports it open. The customer distance-fee switch is enabled. The database currently has 0 operational orders, 0 courier profiles, 0 courier wallet entries, 0 courier settlements, and 0 catalog orders. Imported directory records cannot be checked out or dispatched.

Operational product-image note: the live `products` table has explicit image-rights status, evidence, verification timestamp, and verifier fields. Current SQL counts show 179 approved/available operational products with HTTPS image URLs, evidence, and manager verification metadata; one additional product remains `original_required` with no image. This records the evidence entered by the manager; it is not an independent legal opinion that every license covers every commercial use. Keep the evidence available for audit and obtain any missing brand-level permission before expanding the same image set to another branch or channel.


## Shift-scoped GPS and imported image-rights verification (2026-12-08)

- Courier GPS is now accepted only when the courier is approved and `is_online = true`; both `courier_heartbeat` and native `courier_ingest_location` reject off-shift samples with `COURIER_NOT_ONLINE`.
- The web and native location trackers start only during an active shift. Native history replay is also gated by active shift state, so an old unsent sample is not replayed after the courier ends the shift.
- The nightly 90-day location-retention job remains active.
- Manager image-rights review for imported catalogue items is implemented through `admin_verify_catalog_import_image_rights`, a SECURITY INVOKER manager-only RPC. A product/listing URL is not treated as permission evidence. The manager must provide a separate HTTPS link to written reuse authorization; verification identity and time are recorded.
- Imported directory approval remains browse-only and does not create an orderable branch or enable imported checkout.
- Manager mutations are written to the private `jib_admin_audit_events` table through guarded database triggers. The manager-only `admin_list_audit_events` RPC is the only client read path; audit payloads exclude customer phone/address, GPS coordinates, and KYC document paths.

## Raw price access verification (2026-12-06)

The customer catalog view is the only non-admin path to imported product prices. Anonymous users have no direct SELECT privilege on the raw `observed_price_mad` or `jib_price_mad` columns. Authenticated direct reads of `catalog_import_products` are restricted by RLS to JIB admins; customer browsing uses the sanitized `customer_catalog_products` view. The view calls a narrow security-definer function that returns prices only for approved products whose source is `public_listing` or `merchant_confirmed`. Role-switched SQL checks passed: 823 rows visible through the public view, 0 prices exposed for `not_public` products, no anon raw-price column access, and 0 base-table rows for a non-admin authenticated role.


The price-returning helper is located in the unexposed `private` schema with a fixed empty search path and only returns prices for approved public-listing or merchant-confirmed records. It is not exposed as a public PostgREST RPC. The public customer view remains the only anonymous path to these prices.
