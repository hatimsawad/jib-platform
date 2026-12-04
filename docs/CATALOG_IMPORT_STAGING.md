# JIB — Competitor catalogue import staging

**Status:** Initial research batch inserted into the JIB Supabase staging tables on 2026-12-04. This is not a customer-facing catalogue and does not create merchant partnerships.

## Initial snapshot

- Source batches: 5 (Dish, Livry, Glovo, Yassir, Kooul)
- Store/brand candidates: 87
- Product observations: 220
- Current live JIB catalogue remains unchanged: 1 store and 113 approved products.
- All imported product prices are competitor observations only. `jib_price_mad` remains NULL until the actual merchant confirms JIB's sale price.
- All image URLs are blank and image rights are marked `original_required`. Generate original JIB product photography or use licensed/merchant-supplied images; do not reuse competitor-hosted image assets.

## Source coverage

| Source | Store candidates | Product observations | What is actually public |
|---|---:|---:|---|
| Dish | 26 | 72 | Public El Menzeh store listing and several public menus; some grocery, parapharmacy and pet-supply product menus were not exposed. |
| Glovo | 39 | 94 | Public Rabat grocery category and several Rabat restaurant/shop menus. |
| Yassir | 4 | 54 | Public Rabat menus for McDonald's Agdal, Burger King Arribat, KFC Carrousel and Resto Crêpes. |
| Kooul | 18 | 0 | Public app listing names these brands and Rabat as a served city; branch-level Rabat availability and menus are not confirmed. |
| Livry | 0 | 0 | Public site confirms restaurant, supermarket, shop, pharmacy and florist categories plus parcel delivery; no public product-level catalogue was found. |

## Import rules

1. These staging tables are administrator-only and protected by RLS. They are not read by the customer catalogue.
2. A store must have verified local branch details, service coverage and merchant authorization before it can be created/approved in `public.stores`.
3. A product must have its exact merchant/branch, current sale price, unit/size/variants, availability and source confirmed before insertion into `public.products`.
4. `observed_price_mad` is only the competitor page's displayed price at import time; it is never copied into `jib_price_mad` automatically.
5. Product descriptions and images are not copied. `image_rights_status='original_required'` means create an original image or obtain a licensed/merchant-supplied image.
6. Kooul brand-only rows are leads, not evidence that a particular Rabat branch exists. Livry remains a category-only source until a public or merchant-provided catalogue is available.
7. Do not mark stores or products approved automatically. Approval is an explicit JIB Manager decision.

## Public sources reviewed

- Dish public storefront: https://app.dishstore.ma/
- Dish public store menu examples: https://app.dishstore.ma/s/897e20a9-c39b-5691-b901-ebd68cfa2844 and https://app.dishstore.ma/s/5b39e935-42d5-452b-a655-23c5acde5e5a
- Glovo Rabat storefront: https://glovoapp.com/en/ma/rabat
- Glovo Rabat grocery category: https://glovoapp.com/en/ma/rabat/categories/groceries_4
- Yassir Food: https://delivery.yassir.com/
- Yassir Market categories: https://yassir.com/fr/morocco/grocery-delivery/
- Kooul public overview: https://kooul.ma/en/about
- Kooul public app listing: https://play.google.com/store/apps/details?id=com.ora.customer
- Livry public overview: https://livry.ma/

Public listing prices can change and must be rechecked with the merchant before launch. The public sources above do not prove permission to use brand logos, menu photography, or to represent a merchant as a JIB partner.
