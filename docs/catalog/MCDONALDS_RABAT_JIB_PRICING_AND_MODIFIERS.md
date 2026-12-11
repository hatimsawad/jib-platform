# McDonald's Rabat — JIB price and modifier policy

Status: owner-confirmed JIB pricing policy, recorded for implementation review. The JIB owner confirms the +5 MAD Maxi Best Of upgrade applies across McDonald's stores; the official website confirms the Maxi Best Of product and its meal choices, while its terms note restaurant-set pricing. No live database was changed.

## Pricing basis

- Best Of prices use the Rabat Glovo listing values previously reviewed and accepted by the JIB owner.
- Maxi Best Of uses a fixed +5 MAD upgrade over the corresponding Best Of price in JIB, confirmed by the owner as common to all McDonald's stores.
- This intentionally supersedes treating the uploaded 8-page PDF's Maxi Best Of amounts as the current JIB selling prices. That PDF remains a separate historical/source reference; its amounts differ from the Rabat listing.
- JIB must store one canonical brand price per product/size and reuse it for every branch of the same brand. Branches must not create divergent prices.
- All amounts are MAD. Delivery fees are not included.

## Best Of / Maxi Best Of prices

| Product | Best Of | Maxi Best Of |
|---|---:|---:|
| Big Tasty | 83 | 88 |
| Big Tasty Chicken | 81 | 86 |
| Chicken Mythic | 81 | 86 |
| McCrispy Tabasco | 73 | 78 |
| McCrispy | 71 | 76 |
| Grand McWrap Bœuf Tasty | 69 | 74 |
| Big Mac | 68 | 73 |
| Triple Cheese | 68 | 73 |
| Grand McWrap Poulet Miel Moutarde | 67 | 72 |
| Grand McWrap Poulet Algérienne | 67 | 72 |
| Double Filet-O-Fish | 67 | 72 |
| McChicken | 66 | 71 |
| Royal Cheese | 65 | 70 |
| Double Cheeseburger | 63 | 68 |
| Chicken McNuggets 6 pcs | 62 | 67 |
| Filet-O-Fish | 62 | 67 |

## Approved modifier price schedule

These are the JIB price deltas accepted by the owner for the unified JIB catalog. The official McDonald's menu confirms Maxi Best Of and the drink-choice structure (including McFizz/Milkshake for a supplement), but does not publish a single public nationwide price table.

| Modifier | Price delta |
|---|---:|
| Upgrade Best Of to Maxi Best Of | +5 MAD |
| Hawaii drink | +1 MAD |
| McFizz drink | +4 MAD |
| Milkshake drink | +6 MAD |
| Extra onion | +2 MAD |
| Extra lettuce | +2 MAD |
| Extra tomato | +2 MAD |
| Extra sauce | +2 MAD |
| Extra cheese | +3 MAD |

The fixed +5 upgrade is represented as a size choice, not an additional second charge on top of a separately priced Maxi product. The checkout must charge exactly one size price.

## Product-specific option applicability

Do not attach the same option groups to every catalog item.

1. **Meal products (Best Of eligible):** size choice (Best Of / Maxi Best Of), one drink choice, and only the fries choices that are actually supported by the branch. Ingredient extras are optional and only shown when that specific product supports them.
2. **Standalone sandwiches / burgers:** no meal-size or drink/fries group. Show only confirmed ingredient extras relevant to that sandwich.
3. **Nuggets / Chicken Box:** do not assume burger ingredient modifiers. Only show confirmed sauce/quantity choices if supported.
4. **Standalone fries:** no drink or sandwich extras. Size only if a verified size/price exists.
5. **Desserts / ice cream:** no default extras. Product-specific topping/size choices only when confirmed.
6. **Beverages / McCafé:** no universal modifiers. Show only product-specific size, milk, syrup, or temperature choices when the exact option and delta are known.
7. **Bundles/offers:** show only the components explicitly included in that bundle and the choices supported by the selected bundle.

## Cart and pricing rules

- One order may contain several products from the same canonical brand and the same selected branch, including different product categories.
- A single product can have zero, one, or several option groups; no empty or irrelevant customization form is shown.
- A group is displayed only when it applies to the selected product and is active for the selected branch/brand.
- Optional groups can be skipped. Required groups enforce their minimum selection.
- Every selected option is validated server-side against the product, branch availability, and current canonical price.
- Persist an immutable order-line snapshot containing product, size, selected options, price deltas, and final unit price.
- Reject stale prices and unavailable choices at checkout; show the customer the refreshed total.
- Do not infer free substitutions or price reductions for removing ingredients unless a specific rule is approved.
- No product, price, branch, modifier, or availability record may be fabricated to fill gaps.

## Rollout gates

- This is a draft implementation policy. It must be mapped to the actual canonical McDonald's catalog records before any data migration.
- Confirm that the 16 meal products map unambiguously to existing imported products and that branch/source duplicates resolve to one canonical brand product.
- Add tests for a meal with no extras, one with multiple extras, a meal with no customization groups, a standalone dessert with no options, a same-branch mixed-product basket, cross-branch rejection, and cross-brand rejection.
- Keep the +5 MAD Maxi upgrade uniform across McDonald's branches in JIB. Product-specific ingredient extras and other choices must still be mapped only to products that actually support them; never copy a generic extras list onto every product.
- No Supabase live writes, migrations, merges, or production deployment are performed by this PR.

## Customer-facing Maxi selection

- On each eligible meal product, the customer can explicitly choose **Best Of** (default, +0 MAD) or **Maxi Best Of** (+5 MAD) before adding the item to the cart.
- The choice is optional and must not be preselected as Maxi. If the customer does not change the default, the item remains Best Of.
- Show this selector only for products confirmed as available in meal format; do not show it for standalone sandwiches, drinks, desserts, or unrelated products.
- The selected size and its single price delta must be saved in the cart/order-line snapshot and revalidated by the server at checkout.
- This documents the required customer behavior; the live customer UI and server-side catalog mapping still need implementation and testing before rollout.
