import test from "node:test";
import assert from "node:assert/strict";
import {
  getCatalogPricePresentation,
  getCatalogStoreCoverageLabel
} from "./customer-catalog.js";

test("public local listings are not described as fully verified delivery branches", () => {
  assert.match(getCatalogStoreCoverageLabel("verified_listing"), /بيانات الفرع الفعلي لم تُربط/);
});

test("brand-only records are not described as confirmed Rabat branches", () => {
  assert.match(getCatalogStoreCoverageLabel("brand_list_only"), /وجود فرع محلي غير مثبت/);
});

test("public listing price is clearly marked as unconfirmed", () => {
  const result = getCatalogPricePresentation({
    jib_price_mad: "49.00",
    observed_price_mad: "49.00",
    price_source_status: "public_listing"
  });
  assert.equal(result.amount, 49);
  assert.equal(result.merchantConfirmed, false);
  assert.equal(result.label, "سعر مرجعي علني غير مؤكد");
});

test("merchant-confirmed price is presented as confirmed", () => {
  const result = getCatalogPricePresentation({
    jib_price_mad: 55,
    price_source_status: "merchant_confirmed"
  });
  assert.equal(result.amount, 55);
  assert.equal(result.merchantConfirmed, true);
  assert.equal(result.label, "سعر مؤكد من التاجر");
});

test("missing and invalid prices never become zero-value prices", () => {
  assert.equal(getCatalogPricePresentation({ jib_price_mad: null }).amount, null);
  assert.equal(getCatalogPricePresentation({ jib_price_mad: "not-a-price" }).amount, null);
  assert.equal(getCatalogPricePresentation({ jib_price_mad: -10 }).amount, null);
});
