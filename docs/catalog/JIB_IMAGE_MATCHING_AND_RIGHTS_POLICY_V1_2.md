# JIB Image Matching & Rights Policy v1.2

Status: implementation specification; applies to every brand, store, branch, and product in JIB.
Date: 2026-12-10.
Scope: replaces only the former image-cleansing policy. It does not authorize reuse of third-party assets or change any other JIB requirements.

## Core rule
Every displayed image must both (1) accurately depict the exact product/variant through its visible characteristics and (2) have documented commercial-use permission for JIB. Visual similarity is not a licence. A brand's public product page, public image URL, or the fact that an image is hosted on the brand's domain does not by itself grant republication rights.

## Mandatory source order
1. Merchant-supplied asset with a signed rights attestation and evidence that the merchant owns or may sublicense the image for JIB commercial use.
2. Independently generated AI image based only on a factual written product specification; never use a brand's official image, screenshot, distinctive branded packaging, trade dress, or known campaign composition as a generation reference. Commercial rights of the generation tool and output must be checked and recorded.
3. Licensed stock asset from Unsplash, Pexels, Pixabay, or another verified provider. Search generic product characteristics, not brand product names. Check the exact licence, attribution requirements, model/property releases, visible logos, and product match.
4. Original JIB photography under a written merchant/branch agreement that explicitly permits commercial use in JIB.
5. ProductPlaceholder. Use until a valid asset is approved; for Tier 1 restaurant/cafe products, treat this as temporary and keep the image acquisition task open.

Do not skip a source tier without recording why it was unavailable or unsuitable. A public URL alone is never evidence of commercial reuse rights.

## Per-product visual specification
Each product needs a structured visual specification covering category-specific attributes: shape, layers, count, colour, ingredients/components, packaging, size, variant, and presentation. Examples:
- Big Mac visual specification: three sesame bun layers, two distinct beef patties with the middle bun visibly between them, plus lettuce, cheese, pickles, onions and sauce. Do not infer that it has three patties.
- McChicken: one crispy chicken fillet, round bun, lettuce and mayonnaise.
- Best Of meal: burger, fries and drink in one frame.
- Coffee: cup and drink type; latte art only when appropriate.
- KFC-style sandwich: crispy chicken, bread, lettuce and sauce; no KFC packaging or logo unless explicitly licensed.
- Electronics: exact model silhouette, camera layout, screen proportions, colour and variant.
- Grocery: exact product type, pack shape, declared volume/weight and SKU; do not invent brand packaging.
These are examples only. Product facts must be checked against current merchant-provided specifications or a reliable official product description. Never use a competitor delivery platform's imagery as an asset or generation reference.

## Approval state machine
candidate -> automated_checks_passed -> visual_review_pending -> approved | rejected.
Only approved assets may be returned by customer-facing catalog queries. Pending/rejected assets must resolve to ProductPlaceholder. Every approval records approved_by, approved_at, visual_match_check='pass', source_type, licence/evidence reference, and the exact product/variant matched.

Automated checks: HTTPS and fetchability; image MIME type; width >800 px where available; file size and aspect ratio sanity; perceptual duplicate check; logo/brand-mark detection; identifiable-person detection; malware/content-type validation. Automated logo/person detection is advisory, not proof. A human reviewer must verify visual match, rights evidence, no prohibited logo/packaging, and product variant.

## License evidence
Store evidence records under a private asset registry, not in a public GitHub repository. Suggested logical paths:
- merchant-supplied/<product_id>.json
- ai-generated/<product_id>.json
- stock/<product_id>.json
- original-photography/<product_id>.json

Minimum fields:
- common: product_id, image_asset_id, source_type, source_url or private storage path, licence/evidence document reference, rights_holder, commercial_use_allowed, review_status, visual_match_check, approved_by, approved_at, review_date, checksum_sha256.
- merchant: merchant_id, upload_date, attestation_signed, attestation_document_ref, verified_by.
- AI: tool, tool_terms_version, prompt_used, characteristics_captured, generation_date, licence_type, generation_job_id.
- stock: provider, source_url, photographer, exact_licence_url, licence_type, search_terms_used, attribution_required, model_release_status, property_release_status.
- original photography: photographer, date, branch, written_agreement_ref, usage_scope.

Never put private contracts, signatures, personal data, credentials, or storage secrets in a public repository. The repository may contain schema/templates and non-sensitive audit metadata only.

## ImageWithFallback v1
- Input: image candidate, approval state, source type, alt text, placeholder category.
- Render an image only if status is approved and visual_match_check is pass.
- Otherwise render a branded JIB ProductPlaceholder with product name and category icon.
- onError switches to placeholder and emits a non-sensitive diagnostic event.
- use loading='lazy' for offscreen images, decoding='async', explicit width/height or aspect ratio; preload only the primary hero image, never every catalog image.
- Optional 'صورة توضيحية' label for AI/stock, controlled by product policy.
- No image URL may bypass approval by being read directly from the imported catalog row.

## Prohibited
- McDonald's, KFC, Burger King, PAUL, or any other official brand images without explicit permission.
- Glovo, Yassir, Deliveroo, or competitor delivery platform images/screenshots.
- Screenshots of retailer/merchant apps without a written licence.
- Prominent third-party logos, identifiable people without appropriate releases, branded wrappers/packaging without permission.
- AI output imitating a known official product photograph, composition, packaging, trade dress, or campaign.
- Any image without a traceable licence record and human approval.
- Any image in pending/fail state.

## Required workflow
1. Inventory all imported and operational products and current image URLs.
2. Classify each product's next route: merchant asset, AI, licensed stock, JIB photography, or placeholder.
3. Submit the inventory for owner review before changing any displayed asset.
4. Acquire candidate assets following the mandatory source order.
5. Run automated checks.
6. Complete human product-match and rights review.
7. Record immutable approval metadata and private evidence.
8. Serve only approved assets; otherwise placeholder.
9. Audit periodically and support revocation.

## Acceptance gates
8. Every displayed image passes visual_match_check='pass'; evidence report includes product_id, image_source, match_check, approved_by.
9. Every displayed image has a private, retrievable licence record; approved image count equals licence-record count.
9.b No displayed image contains prohibited logos or identifiable people; retain automated and human review evidence.
9.c ProductPlaceholder renders cleanly for every product without an approved image.
10. Automated tests prove pending, rejected, missing-rights, failed-load, and invalid-URL images never render as product imagery.

## Current JIB implementation facts (2026-12-10)
- The linked live catalog has 823 imported product rows with image URLs retained for manager review; zero imported images have verified reuse evidence.
- The live operational catalog has 180 product rows; 179 have image URLs and recorded rights evidence, and one has no image.
- Feature branch `catalog/universal-product-customization` now contains the v1.2 implementation draft: visual-review fields, private review audit, manager-only approval RPCs for imported and operational products, customer-view gating, and the customer-side `ImageWithFallback` component.
- The JIB Manager image-review screen now covers both imported catalog products and operational products, recording source type, visual-review notes, and the characteristics checked before approval.
- The migration is NOT applied to Supabase. Existing operational images have not yet been visually reviewed under v1.2; when the migration is eventually applied, they will remain hidden from customer views until reviewed and approved.
- No replacement images have yet been generated, acquired, uploaded, or approved. Automated logo/person detection, image dimension/fetch checks, and complete source-specific licence metadata capture remain outstanding.
- The JavaScript helper's five focused policy cases were run locally and passed. The full repository test/build suite and pgTAP migration tests have not been run against a complete checkout and disposable clean-bootstrap database.
- No live image URLs, product rows, or approvals were changed.
