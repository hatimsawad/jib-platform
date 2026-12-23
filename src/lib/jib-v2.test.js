import test from "node:test";
import assert from "node:assert/strict";
import {
  AVAILABILITY_COPY,
  PRICE_DISCLOSURE_COPY,
  jibAddonForReference,
  priceFromReference,
  resolveReferenceRange,
  compareCashierPrice,
  aggregateLowerCashierDifferences,
  canTransitionOrder,
  nextOrderStatuses,
  customerDecisionLabel,
  isValidSourceReference,
  CASHIER_DELTA_POLICY
} from "./jib-v2.js";

test("v2.0 markup boundaries are strict and non-overlapping", () => {
  const cases = [
    [9.99, 0], [10.00, 0.50], [24.99, 0.50],
    [25.00, 1.00], [79.99, 1.00], [80.00, 2.00]
  ];
  for (const [reference, addon] of cases) {
    assert.equal(jibAddonForReference(reference), addon, String(reference));
  }
});

test("display price uses the prescribed reference markup", () => {
  assert.equal(priceFromReference(9.99), 9.99);
  assert.equal(priceFromReference(10), 10.5);
  assert.equal(priceFromReference(25), 26);
  assert.equal(priceFromReference(80), 82);
});

test("range price takes upper bound and flags the estimate", () => {
  const result = resolveReferenceRange({ low: 60, high: 65 });
  assert.deepEqual(
    { referencePrice: result.referencePrice, jibAddon: result.jibAddon, jibPrice: result.jibPrice, isEstimate: result.isEstimate },
    { referencePrice: 65, jibAddon: 1, jibPrice: 66, isEstimate: true }
  );
  assert.equal(result.displayLabel, "سعر تقديري يُثبَّت عند الكاشير");
  assert.throws(() => resolveReferenceRange({ low: 65, high: 60 }), RangeError);
});

test("cashier lower by more than 1 DH creates a quantity-aware credit/refund", () => {
  const result = compareCashierPrice({ jibUnitPrice: 20, cashierUnitPrice: 18.99, quantity: 3 });
  assert.equal(result.action, "refund_or_credit");
  assert.equal(result.customerCreditOrRefund, 3.03);
  assert.equal(result.requiresCustomerDecision, false);
});

test("cashier lower line amount above 1 DH creates a quantity-aware credit", () => {
  const result = compareCashierPrice({ jibUnitPrice: 20, cashierUnitPrice: 19, quantity: 2 });
  assert.equal(result.action, "refund_or_credit");
  assert.equal(result.customerCreditOrRefund, 2);
  assert.equal(result.lineDifference, 2);
});

test("cashier lower differences are aggregated across the full order", () => {
  assert.deepEqual(aggregateLowerCashierDifferences([0.4, 0.35, 0.25]), {
    totalDifference: 1,
    customerCreditOrRefund: 0,
    jibAbsorbs: 1
  });
  assert.deepEqual(aggregateLowerCashierDifferences([0.5, 0.75]), {
    totalDifference: 1.25,
    customerCreditOrRefund: 1.25,
    jibAbsorbs: 0
  });
});

test("cashier price equal to JIB has no adjustment", () => {
  assert.equal(compareCashierPrice({ jibUnitPrice: 20, cashierUnitPrice: 20 }).action, "no_adjustment");
});

test("cashier higher: +2 DH within both limits is absorbed, +4 DH needs a decision", () => {
  assert.equal(compareCashierPrice({ jibUnitPrice: 50, cashierUnitPrice: 52 }).action, "jib_absorbs");
  assert.equal(compareCashierPrice({ jibUnitPrice: 72, cashierUnitPrice: 75 }).action, "jib_absorbs");
  assert.equal(compareCashierPrice({ jibUnitPrice: 72, cashierUnitPrice: 76 }).action, "await_customer_decision");
  assert.equal(compareCashierPrice({ jibUnitPrice: 72, cashierUnitPrice: 75.01 }).action, "await_customer_decision");
  assert.equal(compareCashierPrice({ jibUnitPrice: 100, cashierUnitPrice: 103 }).action, "jib_absorbs");
  assert.equal(compareCashierPrice({ jibUnitPrice: 100, cashierUnitPrice: 105 }).action, "await_customer_decision");
});

test("cashier lower by 2 DH returns the amount and 0.50 DH stays with JIB", () => {
  const larger = compareCashierPrice({ jibUnitPrice: 20, cashierUnitPrice: 18, quantity: 1 });
  assert.equal(larger.action, "refund_or_credit");
  assert.equal(larger.customerCreditOrRefund, 2);
  const minor = compareCashierPrice({ jibUnitPrice: 20, cashierUnitPrice: 19.5, quantity: 1 });
  assert.equal(minor.action, "retain_minor_difference");
  assert.equal(minor.customerCreditOrRefund, 0);
});

test("customer decision states are separate from the purchase journey", () => {
  assert.equal(canTransitionOrder("shopping", "awaiting_customer_decision"), true);
  assert.equal(canTransitionOrder("awaiting_customer_decision", "shopping"), true);
  assert.equal(canTransitionOrder("awaiting_customer_decision", "cancelled"), true);
  assert.equal(canTransitionOrder("awaiting_customer_decision", "refunded"), true);
  assert.equal(canTransitionOrder("placed", "paid_at_cashier"), false);
  assert.deepEqual(nextOrderStatuses("paid_at_cashier"), ["en_route", "cancelled"]);
});

test("approved wording and decision labels stay exact", () => {
  assert.equal(AVAILABILITY_COPY, "التوفر: يُؤكَّد عند الشراء المباشر من المتجر");
  assert.equal(PRICE_DISCLOSURE_COPY("2026-12-23"), "أسعار جيب مبنية على مرجع سوق مرصود بتاريخ 2026-12-23، وقد تختلف حسب الفرع والعرض");
  assert.equal(customerDecisionLabel("accept_difference"), "الموافقة على الفرق");
  assert.equal(customerDecisionLabel("substitute"), "استبدال الصنف");
  assert.equal(customerDecisionLabel("cancel_item"), "إلغاء الصنف واسترجاع قيمته");
});

test("source metadata must have source, date and branch or area", () => {
  assert.equal(isValidSourceReference("Source A", "2026-12-23", "Agdal"), true);
  assert.equal(isValidSourceReference("", "2026-12-23", "Agdal"), false);
  assert.equal(isValidSourceReference("Source A", "bad-date", "Agdal"), false);
});

test("cashier comparison assumptions are explicit and traceable", () => {
  assert.deepEqual(CASHIER_DELTA_POLICY, {
    comparisonBasis: "per_unit",
    lowerPriceRefundThresholdDh: 1,
    lowerPriceRefundThresholdScope: "order_aggregate",
    smallDeltaAbsorbedByJib: true,
    higherPriceMaxDifferenceDh: 3,
    higherPriceMaxPercent: 5,
    higherPriceRequiresBothLimits: true
  });
});
