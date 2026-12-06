# JIB customer-facing approved catalog

Updated: 2026-12-06

## What is published

The customer app reads two narrowly scoped, read-only Supabase views:

- `public.customer_catalog_stores`
- `public.customer_catalog_products`

Both views use `security_invoker = true`, retain the underlying RLS policies, and return only rows marked `approved_for_import` with an authorized store record. The anonymous role receives column-level SELECT access only to the approved public fields required by the views. Internal evidence and product image URLs are not exposed through these views.

## Current catalog snapshot

- 236 approved store records are visible in the customer directory.
- 218 records are tagged `verified_listing`: a public local listing was found, but the import record does not itself contain a verified delivery branch address, hours or operating state.
- 18 records are tagged `brand_list_only`: brand identity is present, but a local Rabat branch is not verified by the source record.
- 676 approved product records are visible under 37 store records.
- The imported product prices are public-listing reference values, not merchant-confirmed prices.
- No imported product image currently has a usable image record in the import table.

## Purchase safety

Imported directory records are browse-only. The customer app does not add imported products to the live cart and does not submit orders against an import record. A live order still requires an operational store and branch, a current merchant-confirmed menu/price, an enabled delivery-fee policy, and an approved courier.

No operational branch rows were invented from category-listing URLs or brand names. No delivery-fee, settlement, courier or live operating settings were changed by this catalog publication.
