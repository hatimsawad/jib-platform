# JIB Retail Variant Rules — Official Source Notes

**Research date:** 2026-12-10  
**Status:** source-backed category rules; no catalog rows or live database changed.

## Samsung Morocco — configurable device variants

Samsung Morocco's official product buying flow explicitly asks the buyer to select:
- Device/model
- Storage capacity (e.g. 256 GB / 512 GB)
- Colour
- Purchase options/offers where applicable

The official S26 pages also warn that model, capacity, color and stock availability vary. JIB must represent sellable combinations as real SKUs or controlled variants; the price and stock must belong to the exact combination, not just the generic phone family. Do not show colors/storage options that are not actually available for the selected seller/branch. Warranty and purchase options are separate attributes, not arbitrary paid add-ons.

Sources:
- https://www.samsung.com/n_africa/smartphones/galaxy-s26/buy/
- https://www.samsung.com/n_africa/smartphones/galaxy-s26-ultra/buy/
- https://www.samsung.com/n_africa/mobile-phone-buying-guide/introducing-samsung-galaxy-s26/

## Grocery, home, beauty, fashion and electronics — shared rules

1. **SKU identity first:** brand, model, pack count, net weight/volume, color, size, capacity, compatibility and EAN/barcode should identify the actual sellable item.
2. **Variants vs modifiers:** a different storage capacity, color, garment size, cosmetics shade, fragrance volume or multipack should be a SKU/variant, not a restaurant-style extra.
3. **Quantity:** normal cart quantity is separate from the SKU variant.
4. **Optional services:** gift wrap, installation, engraving, delivery assembly or warranty extension may be options only if the actual seller offers them and the price/terms are documented.
5. **No invented attributes:** never create color/size/shade/volume options by guessing from a generic product image or global brand site. Require local Morocco product data or merchant confirmation.
6. **Stock and branch:** variant availability and price may differ by seller/branch; validate the exact variant at checkout.
7. **No irrelevant customization:** packaged electronics, cleaning products and standard grocery SKUs should normally show only quantity; fresh counter products may expose preparation requests if the seller supports them.

## Evidence still required

The official Samsung buying flow confirms model/storage/color selection. This does not establish that every other JIB retail brand (Bricoma, Yatout, MAC, L'Occitane, Beauty Success, etc.) exposes the same options. Each brand's Morocco catalog and product page must be checked separately before options are activated.
