# McDonald's Rabat catalog image and product import

Updated: 2026-12-07

## Scope
- Store: McDonald's Rabat (existing JIB operational store)
- Source product imagery: official McDonald's Maroc product assets and the current McDonald's Rabat Yassir listing.
- Additional products and prices: the owner-provided `produits_photo_prix.pdf` for McCafé, breakfast, desserts, and beverage items not present in the current Rabat delivery listing.

## Changes
- Matched 99 existing products to official McDonald's Maroc image assets.
- Matched 7 existing fries/sauce products to exact images in the McDonald's Rabat Yassir listing.
- Added 66 missing products from the supplied menu reference, each with an official McDonald's Maroc image URL.
- Added 1 further `Donut + Smoothie` draft at 35 DH, left pending and unavailable because the source menu did not provide a verifiable local Rabat image/listing match.
- Added manager-only RPC `public.admin_verify_product_image_rights(uuid[], text)`; hardened it as SECURITY INVOKER with column-limited UPDATE grants and the existing admin-aware RLS policy.
- Cross-checked all 103 products on the current Rabat Yassir listing against JIB. All 103 names are present; corrected the one remaining price mismatch (Best Of McCrispy to 73 DH). Also corrected McCrispy to 60 DH and Petit Hawaii to 18 DH.

## Verified live database result
- 180 product rows in total.
- 179 approved and available for customers.
- 172 approved/available products have images with recorded verification.
- 7 legacy exclusive-offer rows still have no exact current image match; they remain visible with the app's image fallback rather than receiving an invented image.
- 1 draft product (`Donut + Smoothie`) remains pending and unavailable until an exact local image/listing match is available.
- Customer catalog view returns all 179 approved/available products and 172 image URLs.

## Price provenance
Existing products were cross-checked against the current Rabat listing; where the local listing supplied a price, that price takes precedence. Prices for newly added McCafé, breakfast, dessert, and beverage items were taken from the owner-provided PDF. These newly added items are catalog entries from that source, not independently price-confirmed by the Rabat Yassir listing.

## Follow-up
- Resolve exact images and local availability for the 7 legacy exclusive offers before treating the catalog as 100% image-complete.
- Confirm the Rabat price/availability of PDF-only McCafé and breakfast entries with the branch when practical.
