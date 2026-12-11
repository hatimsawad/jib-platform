import test from "node:test";
import assert from "node:assert/strict";
import {
  getProductImageFallback,
  isApprovedProductImage,
  shouldLabelIllustrativeImage
} from "./product-image-policy.js";

const base = {
  image_url: "https://cdn.example.test/item.webp",
  image_visual_match_status: "pass",
  image_source_type: "merchant_supplied"
};

test("renders only HTTPS images with passed visual review and a known source", () => {
  assert.equal(isApprovedProductImage(base), true);
});

test("hides images pending or rejected by visual review", () => {
  assert.equal(isApprovedProductImage({...base, image_visual_match_status: "pending"}), false);
  assert.equal(isApprovedProductImage({...base, image_visual_match_status: "fail"}), false);
});

test("hides images with missing, insecure, or unsupported sources", () => {
  assert.equal(isApprovedProductImage({...base, image_url: "http://cdn.example.test/item.webp"}), false);
  assert.equal(isApprovedProductImage({...base, image_source_type: null}), false);
  assert.equal(isApprovedProductImage({...base, image_source_type: "competitor_delivery_app"}), false);
});

test("AI and stock assets are marked illustrative only after approval", () => {
  assert.equal(shouldLabelIllustrativeImage({...base, image_source_type: "ai_generated"}), true);
  assert.equal(shouldLabelIllustrativeImage({...base, image_source_type: "stock"}), true);
  assert.equal(shouldLabelIllustrativeImage(base), false);
});

test("fallback copy distinguishes pending and rejected assets", () => {
  assert.equal(getProductImageFallback({image_visual_match_status: "pending"}), "الصورة قيد المراجعة");
  assert.equal(getProductImageFallback({image_visual_match_status: "fail"}), "تم رفض الصورة");
  assert.equal(getProductImageFallback({}), "الصورة قيد الإضافة");
});
