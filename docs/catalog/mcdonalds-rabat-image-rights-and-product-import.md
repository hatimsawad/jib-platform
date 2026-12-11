# McDonald's Rabat catalog image and product import

Updated: 2026-12-07

## Scope
- Store: McDonald's Rabat (existing JIB operational store)
- Source product imagery: official McDonald's Maroc product assets, the current McDonald's Rabat Yassir listing, and exact McDonald's Rabat Glovo catalog image matches for offer bundles.
- Additional products and prices: the owner-provided `produits_photo_prix.pdf` for McCafé, breakfast, desserts, and beverage items not present in the current Rabat delivery listing.

## Changes
- Matched 99 existing products to official McDonald's Maroc image assets.
- Matched 7 existing fries/sauce products to exact images in the McDonald's Rabat Yassir listing.
- Added 66 missing products from the supplied menu reference, each with an official McDonald's Maroc image URL.
- Added exact Glovo Rabat images for 5 offer bundles and official McDonald's main-item imagery for 2 other bundles. The two representative images have descriptions clarifying the featured main item.
- Added 1 further `Donut + Smoothie` draft at 35 DH, left pending and unavailable because no exact local Rabat image/listing match was found.
- Added manager-only RPC `public.admin_verify_product_image_rights(uuid[], text)`; hardened it as SECURITY INVOKER with column-limited UPDATE grants and the existing admin-aware RLS policy.
- Cross-checked all 103 products on the current Rabat Yassir listing against JIB. All 103 names are present; corrected the remaining price mismatches (Best Of McCrispy to 73 DH, McCrispy to 60 DH, Petit Hawaii to 18 DH).

## Verified live database result
- 180 product rows in total.
- 179 approved and available for customers.
- All 179 approved/available products have an image URL and recorded manager verification.
- Customer catalog view returns all 179 approved/available products and all 179 image URLs.
- 1 draft product (`Donut + Smoothie`) remains pending and unavailable until an exact local image/listing match is available.

## Price provenance
Existing products were cross-checked against the current Rabat listing; where the local listing supplied a price, that price takes precedence. Prices for newly added McCafé, breakfast, dessert, and beverage items were taken from the owner-provided PDF. These newly added items are catalog entries from that source, not independently price-confirmed by the Rabat Yassir listing.

## Follow-up
- Confirm the Rabat price and availability of PDF-only McCafé and breakfast entries with the branch when practical.
