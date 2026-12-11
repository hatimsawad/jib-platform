const ALLOWED_IMAGE_SOURCES = new Set([
  "merchant_supplied",
  "ai_generated",
  "stock",
  "original_photography"
]);

export function isApprovedProductImage(product = {}) {
  const url = typeof product.image_url === "string" ? product.image_url.trim() : "";
  return /^https:\/\//i.test(url) &&
    product.image_visual_match_status === "pass" &&
    ALLOWED_IMAGE_SOURCES.has(product.image_source_type);
}

export function getProductImageFallback(product = {}) {
  if (product.image_visual_match_status === "fail") return "تم رفض الصورة";
  if (product.image_visual_match_status === "pending") return "الصورة قيد المراجعة";
  return "الصورة قيد الإضافة";
}

export function shouldLabelIllustrativeImage(product = {}) {
  return product.image_visual_match_status === "pass" &&
    ["ai_generated", "stock"].includes(product.image_source_type);
}
