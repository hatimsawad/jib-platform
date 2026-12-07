# JIB customer-facing approved catalog

Updated: 2026-12-07

## What is published

The customer app reads two narrowly scoped, read-only Supabase views:

- `public.customer_catalog_stores`
- `public.customer_catalog_products`

Both views use `security_invoker = true` and retain the underlying RLS policies. They return records marked `approved_for_import`; partnership status is exposed separately so unverified listings are clearly labelled and remain browse-only. The anonymous role receives limited SELECT access to the fields required by the views. Internal evidence and source URLs are not exposed; product image URLs are exposed only when the image-rights status is `licensed` or `merchant_supplied`.

## Current catalog snapshot (2026-12-06)

- 340 directory records are visible in the public browse view because they are marked `approved_for_import`: 84 `branch_listing` and 256 `brand_listing`.
- 290 records have `partnership_status = authorized` (54 branch listings and 236 brand listings); 50 remain `unverified` (30 branch listings and 20 brand listings) and are labelled separately in the customer UI.
- By coverage classification, 302 records are `verified_listing` (272 authorized and 30 unverified); 38 are `brand_list_only` (18 authorized and 20 unverified). `verified_listing` is a catalog coverage label, not proof of a signed commercial contract or an operational JIB branch.
- 823 approved imported products are visible as browse-only reference data. 768 belong to stores marked `authorized`, and 55 belong to stores marked `unverified`; neither group becomes orderable through this view. 820 have `public_listing` price sources; 3 are `not_public`. The public view masks both price columns for `not_public` rows.
- 823 imported product rows have an image URL and are marked `licensed` in the import table. URL presence and rights metadata were checked; successful HTTP loading/rendering of every image has not yet been verified.
- The separate operational catalog contains 1 approved store (McDonald's El Menzeh, Rabat), 1 approved branch currently set to schedule-based opening hours, and 113 approved/available products with price and image URL fields. Only operational stores/branches can receive orders.

## Purchase safety

Imported directory records are browse-only. The customer app does not add imported products to the live cart and does not submit orders against an import record. A live order still requires an operational store and branch, a current merchant-approved menu/price, an enabled delivery-fee policy, and an approved courier. At the current snapshot there are no operational orders, no courier profiles, one JIB admin account, one McDonald's merchant-owner membership, and two registered Auth users.

No operational branch rows were invented from category-listing URLs or brand names. No delivery-fee, settlement, courier or live operating settings were changed by this catalog publication.

Operational product-image note: all 113 live product image URLs currently point to Glovo-hosted domains (109 `glovo.dhmedia.io`, 4 `glovoapp.com`). The operational `products` table has no image-rights status field, so URL presence is not proof that the branch's approval covers reuse of Glovo-hosted photography. Confirm that permission or replace these with merchant-supplied official images before production.


## Raw price access verification (2026-12-06)

The customer catalog view is the only non-admin path to imported product prices. Anonymous users have no direct SELECT privilege on the raw `observed_price_mad` or `jib_price_mad` columns. Authenticated direct reads of `catalog_import_products` are restricted by RLS to JIB admins; customer browsing uses the sanitized `customer_catalog_products` view. The view calls a narrow security-definer function that returns prices only for approved products whose source is `public_listing` or `merchant_confirmed`. Role-switched SQL checks passed: 823 rows visible through the public view, 0 prices exposed for `not_public` products, no anon raw-price column access, and 0 base-table rows for a non-admin authenticated role.


The price-returning helper is located in the unexposed `private` schema with a fixed empty search path and only returns prices for approved public-listing or merchant-confirmed records. It is not exposed as a public PostgREST RPC. The public customer view remains the only anonymous path to these prices.


## McDonald's menu reconciliation (2026-12-07)

The owner-supplied `produits_photo_prix.pdf` was compared with the live operational McDonald's menu. Sample price differences were found for McFizz (+2 MAD in JIB), MilkShake (+2 MAD), Eau Sidi Ali (+2 MAD), and multiple McFlurry items (+2 MAD). The PDF also includes McCafé, breakfast, pastry, tea and smoothie items that are not present as direct operational product rows. No prices or products were changed. See `docs/MCDONALDS_MENU_RECONCILIATION.md` before confirming the commercial menu.
