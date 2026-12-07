# McDonald's El Menzeh — menu and price reconciliation

Updated: 2026-12-07

## Source of reference

The owner-supplied file `produits_photo_prix.pdf` (uploaded 2026-11-29) contains photos and prices described in the document as taken from the ordering kiosk and the Livry order. It is an internal reference supplied by the owner, not a live price feed.

## Current operational catalog snapshot

The linked JIB database currently has:

- Store: McDonald's — `approved`.
- Branch: McDonald's El Menzeh, Rabat — `approved`, `is_open = true`, automatic hours.
- Operational products: 113 approved, all currently available, each with a price and an image URL.
- All 113 operational product image URLs currently point to Glovo-hosted domains: 109 `glovo.dhmedia.io` and 4 `glovoapp.com`.
- The operational `products` table does not store a price-source or image-rights evidence field. The presence of a price or URL must not be presented as merchant-confirmed proof.

## Sample price differences that need branch confirmation

These examples compare similarly named items in the supplied PDF with current operational product prices. They are evidence of a reconciliation gap, not permission to overwrite prices:

| Item | Owner PDF | Current JIB product row | Difference |
|---|---:|---:|---:|
| McFizz Mojito | 20 MAD | 22 MAD | +2 MAD |
| McFizz Pamplemousse | 20 MAD | 22 MAD | +2 MAD |
| McFizz Fruit de la passion | 20 MAD | 22 MAD | +2 MAD |
| McFizz Piña Colada | 20 MAD | 22 MAD | +2 MAD |
| MilkShake Fraise | 22 MAD | 24 MAD | +2 MAD |
| MilkShake Vanille | 22 MAD | 24 MAD | +2 MAD |
| Eau Sidi Ali | 13 MAD | 15 MAD | +2 MAD |
| McFlurry Pistachio Kataif | 30 MAD | 32 MAD | +2 MAD |
| Golden McFlurry | 30 MAD | 32 MAD | +2 MAD |
| McFlurry Oreo Chocolat | 28 MAD | 30 MAD | +2 MAD |
| McFlurry Oreo Caramel | 28 MAD | 30 MAD | +2 MAD |
| McFlurry Kitkat | 28 MAD | 30 MAD | +2 MAD |
| McFlurry Nature | 28 MAD | 30 MAD | +2 MAD |
| McFlurry M&M's | 28 MAD | 30 MAD | +2 MAD |

The PDF's `Maxi Best Of` items should not be compared as identical to JIB's `Best Of` products until the branch confirms the menu size and included sides/drink. The PDF also marks some products as `Épuisé`; those must remain unavailable unless the branch confirms otherwise.

## Catalog completeness

The PDF includes a broad McCafé/breakfast/pastry/tea/smoothie selection (croissants, pain au chocolat, Pop Dots, espresso drinks, teas, éclairs, muffins, cakes and combos). The current operational product table does not contain direct rows for most of the 50 named McCafé/breakfast items checked in the reconciliation query. Only a partial name match for orange juice was found, and it is listed as `Petit Jus d'orange` at a different price. This means the existing 113-row operational menu is not a faithful complete import of the owner PDF.

## Safe release decision

- No live prices were changed during this audit.
- No new products were inserted into the operational catalog.
- Do not silently replace current prices with the PDF values, because the source may reflect a different branch, size, or date.
- Before opening customer checkout, obtain the current branch-confirmed menu and price list, map each item/size, mark sold-out items unavailable, and replace Glovo-hosted photos with merchant-supplied or explicitly licensed originals.
- After confirmation, update the operational menu through JIB Manager and run a real order total test.

## Related system behavior

Imported catalog entries remain browse-only and are not added to the live cart. Only the approved operational store/branch/products can be ordered. Customer checkout remains blocked until the manager explicitly enables a configured delivery fee.
