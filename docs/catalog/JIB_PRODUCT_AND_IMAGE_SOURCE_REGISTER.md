# JIB product catalog and image-source register

Last reviewed: 2026-12-10. This document separates product-data sources from image-reuse permission.

## Verified catalog state in the linked Supabase project

| Dataset | Count | Customer behavior |
|---|---:|---|
| Imported catalog stores | 340 | Browse-only directory records; not automatically orderable |
| Imported catalog products | 823 | Browse-only product records |
| Imported products with observed source price | 820 | Source price retained |
| Imported products with JIB price | 822 | No global +2 MAD markup is currently applied |
| Imported products with stored image URL | 823 | Raw source URLs retained for manager review |
| Imported images with verified reuse evidence | 0 | Public customer catalog masks all of these images pending rights review |
| Operational products | 180 | Product rows in the operational catalog; only approved/available rows are orderable |
| Operational products with images and recorded rights evidence | 179 | One operational product currently has no image; 179 have an image and verified rights evidence |

No duplicate normalized product names were found within the imported store/product groups. Three imported products have no observed source price; one has no JIB price.

## Image policy v1.2 and full audit inventory

- Policy: [JIB Image Matching & Rights Policy v1.2](JIB_IMAGE_MATCHING_AND_RIGHTS_POLICY_V1_2.md).
- Full read-only product audit: [JIB Image Audit 2026-12-10](JIB_IMAGE_AUDIT_2026-12-10.csv) (823 imported + 180 operational product rows).
- Imported catalog: 823/823 have stored image URLs; 0/823 have recorded rights evidence or verified approval.
- Operational catalog: 180 product rows; 179/180 have an image and recorded verified rights evidence; 1/180 has no image.
- The CSV's recommended route is triage guidance only. It does not constitute visual review, a licence, or image approval.
- No image URLs or rights records were changed while producing this inventory.

## Image host audit

The live host distribution was re-queried on 2026-12-10. Top hosts (individual hostnames, not aggregated brand families):

| Host | Image URLs | Handling |
|---|---:|---|
| glovo.dhmedia.io | 392 | Competitor delivery CDN; do not reuse |
| dishstore.ma | 67 | Source/rights and exact product match must be verified |
| delivery.yassir.com | 56 | Competitor delivery CDN; do not reuse |
| www.bricoma.ma | 47 | Merchant permission required; official domain alone is not a licence |
| cdnprd.marjanemall.ma | 16 | Merchant permission required |
| media.electroplanet.ma | 16 | Merchant permission required |
| storage.googleapis.com | 12 | Storage host does not identify rights holder; investigate source |
| www.nespresso.com | 11 | Merchant permission required |
| www.marwa.com | 8 | Merchant permission required |
| api.allonaya.ma | 7 | Source/rights and exact product match must be verified |
| nyscollection.ma | 6 | Source/rights and exact product match must be verified |
| Other hosts | 185 | Individual source and rights review required |

The Yassir family also has 3 URLs on food.yassir.io (59 combined Yassir-hosted URLs).
A domain being owned by a brand or retailer is not, by itself, proof that JIB may republish its images. Keep imported images masked until the manager records evidence through the image-rights review workflow.

## Primary catalog sources identified

These are starting points for checking exact names, descriptions, variants, and prices. Product facts and image reuse rights must be recorded separately.

| Brand / retailer | Primary source | Notes |
|---|---|---|
| McDonald's Maroc | https://www.mcdonalds.ma/notre-menu/nos-produits/ | Official menu source; the saved user-provided McDonald's product/photo/price PDF is the source for the 101 extracted product images. Operational JIB catalog currently has 179 approved products with images and recorded rights evidence. |
| Burger King Maroc | https://burgerkingmaroc.ma/ | Official local brand/franchise source; use for menu verification, not competitor image reuse. |
| PAUL Maroc | https://www.paul-maroc.com/boutique | Official Morocco shop/catalog source; compare the 26 imported products and 23 observed prices against the current local assortment. |
| YOKA Sushi | https://commander.yokasushi.com/ | Official ordering source; compare the 28 imported products and prices. |
| Tacos Avenue | https://www.tacos-avenue.com/carte-tacos-avenue/ and https://restaurants.tacos-avenue.com/tacos-rabat/ | Official brand menu and Rabat restaurant page; use for product names/categories. Confirm Rabat-specific prices separately; the brand page does not prove image-reuse permission. |
| Bricoma | https://www.bricoma.ma/ | Official retailer product pages; 76 imported products. |
| Marjane | https://www.marjane.ma/courses-en-ligne/ and https://www.marjane.ma/contenu/nos-catalogues | Official Morocco grocery product pages and catalogues; useful for current SKU names and prices. |
| Marjane Mall | https://www.marjanemall.ma/ | Official retail marketplace; compare against Marjane Market and Marjane Hyper records separately. |
| Electroplanet | https://www.electroplanet.ma/ | Official electronics retailer product pages; 15 imported products in the current catalog snapshot. |
| Nespresso Morocco | https://www.nespresso.com/ma/en | Official product catalog; 11 imported products. |
| Carrefour Morocco | https://www.carrefour.ma/ | Official retailer source. Catalogue PDFs may label images “photos non contractuelles”; do not use those as exact product packshots. |

KFC Morocco is present in the imported catalog, but no reliable official Morocco restaurant-menu source was verified in this pass. The domain kfc.ma belongs to an unrelated engineering-decision product and explicitly disclaims any relation to the restaurant chain; do not use it. Seek a confirmed KFC Morocco brand channel or merchant-provided assets. Tacos Avenue does have an official menu and a Rabat restaurant page; use these to verify item names/categories, while checking Rabat-specific prices and image permissions separately.

## Price policy state

- The imported directory currently retains source prices; 820 products have the same observed and JIB price.
- A +2 MAD markup is not applied. It was discussed as an idea, not treated as an approved global pricing rule.
- Do not add a markup or merchant commission without explicit user approval.
- For operational McDonald's products, use the current approved local product prices and do not confuse single-item prices with meal/Maxi Best Of prices.

## Workflow for each imported image

1. Match the image to the exact product variant, size, and package.
2. Prefer merchant-supplied or official brand-owned image assets.
3. A public product page or image URL proves where the asset was found, not that JIB may republish it commercially.
4. Store a separate HTTPS link to the written merchant/brand permission or license. Do not use the image URL or public product page as the permission evidence.
5. JIB Manager records the evidence through the manager-only image-rights review action. The database stores the verifier and timestamp and rejects missing/non-HTTPS image or evidence URLs.
6. Only then allow the customer catalog view to expose the image.
7. If no explicit permission exists, keep the neutral placeholder and leave the image hidden.

## Important distinction

The 340 imported stores and 823 imported products are a catalog directory, not 340 contracted, order-ready stores. Only the approved operational store/branch and its 179 approved products are currently orderable. New branches remain subject to the agreed manager approval and operational readiness checks.
