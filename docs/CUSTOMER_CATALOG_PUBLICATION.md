# JIB customer-facing approved catalog

Updated: 2026-12-08

## What is published

The customer app reads two narrowly scoped, read-only Supabase views:

- `public.customer_catalog_stores`
- `public.customer_catalog_products`

Both views use `security_invoker = true` and retain the underlying RLS policies. They return records marked `approved_for_import`; partnership status is exposed separately so unverified listings are clearly labelled and remain browse-only. The anonymous role receives limited SELECT access to the fields required by the views. Internal evidence and source URLs are not exposed; product image URLs are exposed only when the image-rights status is `licensed` or `merchant_supplied`.

## Current catalog snapshot (2026-12-06)

- 340 directory records are visible in the public browse view because they are marked `approved_for_import`.
- 290 records have `partnership_status = authorized`; 50 remain `unverified` and are labelled as such in the customer UI.
- 302 records are tagged `verified_listing` (272 authorized and 30 unverified); 38 are `brand_list_only` (18 authorized and 20 unverified). A listing is not proof of an operational delivery branch.
- 823 approved imported products are visible. 820 have `public_listing` price sources; 3 are `not_public`. The public view now masks both price columns for `not_public` rows.
- Imported products with an image URL do not automatically expose it. An image appears only after a manager records an HTTPS link to explicit written image-reuse authorization, a verifier identity, and verification timestamp; a product/listing URL alone is not permission.
- The separate operational catalog contains 1 approved store (McDonald's), 1 approved branch, and 179 approved/available products with price and image URL fields. Only operational stores/branches can receive orders.

## Purchase safety

Imported directory records are browse-only. The customer app does not add imported products to the live cart and does not submit orders against an import record. Manager approval of a directory record is not merchant authorization, a live branch, or checkout permission. A live order still requires an operational store and branch, a current merchant-approved menu/price, an enabled delivery-fee policy, and an approved courier. At the current snapshot there are no operational orders and no approved courier profiles.

No operational branch rows were invented from category-listing URLs or brand names. No delivery-fee, settlement, courier or live operating settings were changed by this catalog publication.

Operational product-image note: all 113 live product image URLs currently point to Glovo-hosted domains (109 `glovo.dhmedia.io`, 4 `glovoapp.com`). The operational `products` table has no image-rights status field, so URL presence is not proof that the branch's approval covers reuse of Glovo-hosted photography. Confirm that permission or replace these with merchant-supplied official images before production.


## Raw price access verification (2026-12-06)

The customer catalog view is the only non-admin path to imported product prices. Anonymous users have no direct SELECT privilege on the raw `observed_price_mad` or `jib_price_mad` columns. Authenticated direct reads of `catalog_import_products` are restricted by RLS to JIB admins; customer browsing uses the sanitized `customer_catalog_products` view. The view calls a narrow security-definer function that returns prices only for approved products whose source is `public_listing` or `merchant_confirmed`. Role-switched SQL checks passed: 823 rows visible through the public view, 0 prices exposed for `not_public` products, no anon raw-price column access, and 0 base-table rows for a non-admin authenticated role.


The price-returning helper is located in the unexposed `private` schema with a fixed empty search path and only returns prices for approved public-listing or merchant-confirmed records. It is not exposed as a public PostgREST RPC. The public customer view remains the only anonymous path to these prices.
