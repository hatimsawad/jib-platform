# JIB Universal Product Customization — Research & Implementation Brief

**Status:** research baseline and implementation contract; not a production feature yet.  
**Scope:** every approved JIB catalog store and product, across restaurants, cafés, bakeries, grocery, retail and other supported categories.  
**Safety:** no Supabase migration applied, no live rows changed, no production deployment.

## 1. Executive decision

JIB will use one data-driven customization engine, not one global set of add-ons. A product shows only choices supported by its actual recipe, menu format, pack/variant data, or a verified merchant/catalog source. Products with no options show no customization panel. Products with one or two choices show only those choices.

The same engine covers different option semantics:
- Meal composition: size/meal tier, side, drink.
- Build-your-own food: size, protein, fillings, sauces, toppings, extras.
- Fixed recipe food: optional removals/add-ons only when verified.
- Drinks/desserts: flavor, size, topping or add-on only when documented.
- Grocery/retail: SKU/pack size/weight/quantity/variant, not restaurant-style ingredients.
- Fresh-counter goods: cut/preparation instructions only where the source explicitly supports it.

## 2. Official-source research log

Research checked on 2026-12-10. Official pages establish product/menu structures and some selection behavior; they do not always publish the complete ordering UI or prices. A menu listing is not proof that every option is available in every branch.

### McDonald's Morocco
- Official menu index lists distinct categories: menus, burgers, wraps, Happy Meal, desserts, drinks, fries, salads/sauces, breakfast and McCafé.
- Official Maxi Best Of product pages describe a meal with a choice of large fries or medium Steakhouse side, and a choice of large soft drink or large juice; McFizz and milkshake are available for a supplement. The product page says Best Of is also available.
- Official drinks page lists distinct beverage SKUs including Coca-Cola, Sprite, Fanta, juices, water, Hawaï and McFizz variants, plus milkshakes.
- JIB rule: show Best Of / Maxi Best Of only on eligible meal-format SKUs; default Best Of, apply the user's approved +5 MAD Maxi delta exactly once. For eligible Maxi menu items, show the side and drink choices; paid drink upgrades only when the corresponding product-specific delta is verified. Do not show meal choices on standalone sandwiches, desserts or drinks. Ingredient extras remain product-specific and require evidence.
- Sources:
  - https://www.mcdonalds.ma/new/notre-menu/nos-produits/menus
  - https://www.mcdonalds.ma/new/notre-menu/nos-produits/menus/maxi-best-of-big-tasty
  - https://www.mcdonalds.ma/notre-menu/nos-produits/menus/maxi-best-of-big-mac
  - https://www.mcdonalds.ma/notre-menu/nos-produits/boissons
  - https://www.mcdonalds.ma/Terms
- Price caveat: McDonald's Morocco terms say restaurant prices/offers may vary by restaurant. The +5 MAD JIB Maxi delta is an explicit user-approved JIB pricing rule, not represented as a published nationwide official price table.

### Burger King Morocco
- Official Morocco menu page lists meal SKUs and standalone burgers, kids meals, drinks, desserts, fries/sides, nuggets, wings and salads as distinct products.
- Product descriptions show ingredient composition for named burgers (e.g. Whopper: beef, tomato, lettuce, onion, pickles, mayonnaise; Steakhouse: beef, bacon, crispy onions, cheese, BBQ sauce).
- Evidence currently confirms a product taxonomy and fixed compositions, not the live ordering customization controls or their prices.
- JIB rule: do not invent a universal remove/add ingredient editor. Add a product's meal/side/drink selectors or ingredient changes only after official ordering UI, branch menu, or merchant confirmation verifies each choice and price. Standalone burgers must not inherit meal controls.
- Sources:
  - https://burgerkingmaroc.ma/menu
  - https://burgerkingmaroc.ma/

### Tacos Avenue (Rabat presence; menu source is brand's official site)
- Official menu separates build-your-own tacos, signature tacos, burgers, wraps, appetizers, salads, kids menu, desserts and drinks.
- Build-your-own tacos include named size tiers (Mini, Simple, Double, Maxi, Mega, Giga).
- Salads are explicitly buildable and mention a choice of meat plus possible supplements (charcuterie, vegetables, cheese).
- Appetizers and some other items mention sauce choice; signature tacos are presented as defined recipes.
- Official Rabat page confirms the Rabat restaurant and says customers can compose their own tacos; it identifies example fillings and house cheese sauce.
- JIB rule: tacos à composer gets structured selectors for size, protein/meat, sauces, and any evidenced add-ons; signature tacos retain their fixed recipe and only show verified allowed changes; salad gets its own options; drinks/desserts do not inherit taco selectors. Do not copy French-market price deltas into Morocco without local confirmation.
- Sources:
  - https://www.tacos-avenue.com/carte-tacos-avenue/
  - https://www.tacos-avenue.com/category/la-carte-tacos-avenue/
  - https://restaurants.tacos-avenue.com/tacos-rabat/

### Carrefour / Bringo Morocco
- Carrefour Morocco's institutional website states it is a showcase site, not the transactional e-commerce platform; purchases are redirected to Bringo.
- Bringo says customers can personalize certain items (examples: choose avocado ripeness, request chicken fillet cut into skewers, minced meat packed into trays).
- Bringo product listings expose unit/pack-size-specific SKUs and a quantity control; grocery items therefore need SKU/pack/weight identity and quantity, not default restaurant modifiers.
- JIB rule: variants are separate SKUs when pack size, weight or brand differs. Offer preparation notes only for fresh items where Bringo or the merchant supports it. Never let a free-text note silently alter the price or product identity.
- Sources:
  - https://carrefour.ma/mentions-legales/
  - https://www.bringo.ma/fr_MA/
  - https://www.bringo.ma/fr_MA/stores/carrefour-hypermarket/surgele-76

### Marjane Morocco
- Official online shopping catalog separates categories such as dairy/eggs, beverages, bakery, grocery, hygiene, home, electronics, toys and more.
- Product listing examples encode package size/volume directly in product names (e.g. 1kg, 6x1L, 8x170ml) and show a price per listed SKU.
- JIB rule: model each size/pack as its own catalog SKU unless the official source exposes a true selectable variant. Quantity is the standard control; do not create ingredient customization for packaged goods.
- Sources:
  - https://www.marjane.ma/
  - https://www.marjane.ma/courses-en-ligne/13-produits

### PAUL Morocco
- Official product page distinguishes bakery, viennoiserie, pastry, savoury, drinks, gift boxes and separate breakfast/menu cards; it supports online ordering/delivery or store pickup.
- Current public page confirms categories/catalogs but does not expose all product-level option controls in the indexed text.
- JIB rule: category-specific variants (size/flavor/format) only where the current local card or merchant source documents them. No inferred add-ons.
- Source: https://www.paul-maroc.com/produits-paul

### KFC Morocco
- Search did not surface an accessible first-party Morocco menu page with enough product-level customization detail to verify option names and prices.
- The official KFC Morocco Google Play app listing describes browsing menu categories, adding items to basket, selecting city/address, checkout and order tracking; it does not document a complete modifier schema.
- JIB rule: treat KFC product customizations as **unverified** until inspected in the official app or confirmed by a participating branch. Do not infer sauces, side swaps, drink upgrades or prices from another country or from Glovo.
- Sources:
  - https://play.google.com/store/apps/details?id=com.kfc.morocco
  - Rabat third-party category reference only (not an authority for JIB modifier rules): https://glovoapp.com/fr/ma/rabat/stores/kfc-rbt

## 3. Universal JIB option model

Use a normalized model that supports:
- `option_groups`: product_id, title, selection_type (single/multiple), required, min_select, max_select, display_order, active.
- `options`: group_id, stable key, label, price_delta_mad, active, display_order, source/evidence reference.
- Product-level policy: no_options / configurable / variant_skus / preparation_note.
- Provenance per group/option: official source URL or merchant confirmation, checked_at, branch/region scope, confidence/status, reviewer.
- Cart snapshot: product id/name, base unit price, chosen option IDs and immutable labels, per-option deltas, calculated unit total, quantity, line total, source version.
- Order snapshot: retain all cart option snapshots; future catalog edits must not rewrite historical orders.

Rules:
1. No option group means no customization UI.
2. Single-select and multi-select obey explicit min/max constraints.
3. Required groups must be completed before adding to cart.
4. Price deltas are non-negative unless a specifically approved discount/choice rule supports a negative adjustment.
5. Client totals are previews only; server recomputes all totals from active database rows.
6. Server rejects unknown, inactive, cross-product or duplicate option IDs and invalid selection counts.
7. Price, option labels, and selected values are snapshotted at order creation.
8. Product/option availability is checked at checkout; never trust browser-supplied unit prices or totals.
9. Catalog store / one-brand-per-order and current GPS requirements remain intact.
10. Existing operational product option groups remain a separate supported path; the catalog engine must not weaken their RLS or access rules.

## 4. Current JIB code/database findings

- Customer catalog UI is in `src/main.jsx`, component `ImportedCatalogStoreScreen`.
- It currently renders a single “Add to cart” action per catalog product; no product details/customization modal is present in this flow.
- Catalog cart stores product + quantity + a client-side `price_mad`; it currently has no selected-option snapshot.
- Checkout currently sends only `product_id` and `quantity` to `create_catalog_order`.
- The live database has `product_option_groups` and `product_options` for operational products (48 groups / 288 options exist, but the sampled active groups query returned none). These tables reference `public.products`, not `catalog_import_products`.
- Live `catalog_order_items` has `customization_snapshot` and `customization_total_mad` columns according to the current schema inspection, but the current order RPC definition still computes only the base catalog price and inserts no customization values. This mismatch must be resolved by a tested migration/RPC update, not by trusting client totals.
- There are two overloads of `create_catalog_order` in the live schema (legacy 5-argument and GPS 7-argument). The GPS overload is the customer path in the current app. Security review of the legacy overload is tracked separately in PR #11.
- No live DB changes were made during this research.

## 5. Implementation phases

### Phase 1 — Evidence-backed product rules
- Build a per-product option manifest with status: verified / merchant-confirmed / unverified / not-applicable.
- Populate only confirmed product-specific choices. Use branch/region scope where menu differences are possible.
- Never mass-apply a modifier template to all products in a brand.

### Phase 2 — Customer experience
- Product card opens a detail sheet only when that product has configurable choices; otherwise the existing quick-add remains.
- Render group controls from database-backed option definitions.
- Show required markers, min/max selection guidance, selected deltas and live line price.
- Preserve selections in cart; edit/remove each configured line independently.
- Accessibility: labels, keyboard/screen-reader semantics, clear selected state, Arabic/French labels where available.

### Phase 3 — Server/database integrity
- Add catalog-specific option tables or safely generalize existing tables without breaking operational products.
- Add immutable customization snapshot fields if absent; current schema already appears to contain snapshot columns and must be rechecked before migration.
- Update the GPS `create_catalog_order` RPC to validate option IDs against the product, calculate deltas server-side, enforce required/min/max constraints, and persist snapshots.
- Ensure transaction rollback on any invalid item and preserve idempotency/one-brand-per-order.
- Revoke unsafe legacy overload execution as already tracked in PR #11.
- Do not apply to production until disposable clean-bootstrap and migration tests pass.

### Phase 4 — Manager controls and governance
- Manager can create/edit product option groups and options, set price deltas, attach source evidence, and scope by branch.
- Require admin approval for imported templates; never auto-publish unverified options.
- Audit every change (actor, timestamp, before/after, evidence).
- Keep a clear “no customization” state for fixed products.

### Phase 5 — Verification
- Unit tests: single/multi selection, min/max, required groups, price math, stale options, duplicate IDs, product mismatch, SKU variants.
- SQL tests: RPC accepts valid choices; rejects forged price, invalid option, inactive option, cross-product option, missing required selection, invalid count; stores immutable snapshots; rollback leaves no partial order.
- UI tests: no options, one option, many options, required choices, optional extras, product without price, region closed, cart restore, edit line, multi-quantity.
- Regression: existing operational product ordering, RLS, GPS, COD and one-brand-per-order unchanged.
- Release gate: clean bootstrap + all relevant tests green; no merge or live migration before that gate.

## 6. Evidence gaps / do-not-infer list

- KFC Morocco product-level modifiers and prices: not verified from a first-party menu source.
- Burger King Morocco live ordering modifiers and price deltas: menu/ingredient composition verified; ordering UI modifiers not yet verified.
- Tacos Avenue Morocco exact local option prices: build-your-own structure verified; do not transfer French-market deltas.
- PAUL product-specific customizations: category cards verified; product-level controls still need current menu/app inspection.
- Any branch-specific availability, prices, swaps, allergens or ingredient removal not expressly documented: require branch/merchant confirmation.
- Brand logos and product images require rights/provenance review; menu text alone does not grant image rights.

## 7. Release constraints

This branch is a research/implementation workstream based on `catalog/mcdonalds-pricing-and-modifiers`. It must remain draft and unmerged until the earlier B1 migration recovery branch passes clean-bootstrap testing and the dependent database/RPC work is reviewed. No production Supabase writes, live migration, production publish, paid service, or changes to FILOVO/BLACKNESS are authorized by this work.
