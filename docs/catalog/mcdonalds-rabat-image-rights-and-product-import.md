# McDonald's Rabat catalog image and product import

Updated: 2026-12-07

## Scope
- Store: McDonald's Rabat (existing JIB operational store)
- Source product imagery: official McDonald's Maroc product assets and the current McDonald's Rabat Yassir listing.
- Additional products and prices: the owner-provided `produits_photo_prix.pdf` (prices preserved as supplied for products missing from the live Rabat catalog).

## Changes
- Matched 99 existing products to official McDonald's Maroc image assets.
- Matched 7 existing fries/sauce products to exact images in the McDonald's Rabat Yassir listing.
- Added 66 missing products from the supplied menu reference, each with an image URL from official McDonald's Maroc product assets.
- Added manager-only RPC `public.admin_verify_product_image_rights(uuid[], text)` to record image-rights verification for the approved catalog.
- Existing product prices were not overwritten where the current Rabat listing already had a local price.

## Verified live database result
- 179 approved/available products.
- 172 products with images and recorded verification.
- 7 legacy exclusive-offer rows still have no exact current image match and remain visible with image fallback.
- Customer catalog view returns all 179 products and 172 image URLs.

## Price provenance
Prices for newly added items were taken from the owner-provided PDF. Existing Rabat product prices were retained where they already existed in JIB; the current Yassir Rabat listing was used as a cross-check, not as an automatic overwrite source.

## Follow-up
- Resolve exact images for the 7 legacy exclusive offers before treating the catalog as 100% image-complete.
- Confirm whether the remaining legacy offers are still sold by the Rabat branch.
