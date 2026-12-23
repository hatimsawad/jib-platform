export const JIB_V2_VERSION = "2.0";
export const AVAILABILITY_COPY = "التوفر: يُؤكَّد عند الشراء المباشر من المتجر";
export const PRICE_DISCLOSURE_COPY = (date) =>
  "أسعار جيب مبنية على مرجع سوق مرصود بتاريخ " + date + "، وقد تختلف حسب الفرع والعرض";
export const SOURCE_LABEL = "مصدر المنتج";

// Confirmed v2.1 cashier policy:
// - higher prices are compared per unit; BOTH the 3 DH and 5% limits must pass.
// - lower-price differences are aggregated across the order; JIB absorbs only an
//   aggregate amount up to 1 DH, while an aggregate above 1 DH is credited/refunded.
export const CASHIER_DELTA_POLICY = Object.freeze({
  comparisonBasis: "per_unit",
  lowerPriceRefundThresholdDh: 1,
  lowerPriceRefundThresholdScope: "order_aggregate",
  smallDeltaAbsorbedByJib: true,
  higherPriceMaxDifferenceDh: 3,
  higherPriceMaxPercent: 5,
  higherPriceRequiresBothLimits: true
});

const toCents = (value, field = "price") => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(field + " must be a finite non-negative number");
  }
  return Math.round((number + Number.EPSILON) * 100);
};
const fromCents = (value) => Number((value / 100).toFixed(2));

export function jibAddonForReference(referencePrice) {
  const cents = toCents(referencePrice, "referencePrice");
  if (cents < 1000) return 0;
  if (cents < 2500) return 0.5;
  if (cents < 8000) return 1;
  return 2;
}

export function priceFromReference(referencePrice) {
  const cents = toCents(referencePrice, "referencePrice");
  const addonCents = Math.round(jibAddonForReference(referencePrice) * 100);
  return fromCents(cents + addonCents);
}

export function resolveReferenceRange({ low, high }) {
  const lowCents = toCents(low, "low");
  const highCents = toCents(high, "high");
  if (highCents < lowCents) throw new RangeError("high must be greater than or equal to low");
  const referencePrice = fromCents(highCents);
  return {
    referencePrice,
    jibAddon: jibAddonForReference(referencePrice),
    jibPrice: priceFromReference(referencePrice),
    isEstimate: highCents !== lowCents,
    displayLabel: highCents === lowCents
      ? "سعر مرجعي"
      : "سعر تقديري يُثبَّت عند الكاشير"
  };
}

/**
 * Compare one order line's actual cashier unit price against the JIB unit price.
 * Lower-price lines expose their line difference; the order-level aggregate
 * decides whether the sum above 1 DH is credited/refunded or retained by JIB.
 * Higher-price limits are evaluated per unit and BOTH limits must pass.
 */
export function compareCashierPrice({ jibUnitPrice, cashierUnitPrice, quantity = 1 }) {
  const jibCents = toCents(jibUnitPrice, "jibUnitPrice");
  const cashierCents = toCents(cashierUnitPrice, "cashierUnitPrice");
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
    throw new RangeError("quantity must be an integer between 1 and 50");
  }
  if (jibCents <= 0) throw new RangeError("jibUnitPrice must be greater than zero");

  const deltaCents = cashierCents - jibCents;
  const absolutePerUnit = Math.abs(deltaCents);
  const percentage = absolutePerUnit / jibCents;

  if (deltaCents <= 0) {
    const lineDifferenceCents = absolutePerUnit * qty;
    const refundCents = lineDifferenceCents > Math.round(CASHIER_DELTA_POLICY.lowerPriceRefundThresholdDh * 100) ? lineDifferenceCents : 0;
    return {
      direction: deltaCents === 0 ? "equal" : "cashier_lower",
      differencePerUnit: fromCents(absolutePerUnit),
      lineDifference: fromCents(absolutePerUnit * qty),
      percentage: Number((percentage * 100).toFixed(4)),
      action: refundCents > 0 ? "refund_or_credit" : absolutePerUnit > 0 ? "retain_minor_difference" : "no_adjustment",
      customerCreditOrRefund: fromCents(refundCents),
      jibAbsorbs: 0,
      requiresCustomerDecision: false
    };
  }

  const withinAbsoluteLimit = absolutePerUnit <= Math.round(CASHIER_DELTA_POLICY.higherPriceMaxDifferenceDh * 100);
  const withinPercentageLimit = absolutePerUnit * 100 <= jibCents * CASHIER_DELTA_POLICY.higherPriceMaxPercent;
  const absorbed = CASHIER_DELTA_POLICY.higherPriceRequiresBothLimits
    ? withinAbsoluteLimit && withinPercentageLimit
    : withinAbsoluteLimit || withinPercentageLimit;
  return {
    direction: "cashier_higher",
    differencePerUnit: fromCents(absolutePerUnit),
    lineDifference: fromCents(absolutePerUnit * qty),
    percentage: Number((percentage * 100).toFixed(4)),
    action: absorbed ? "jib_absorbs" : "await_customer_decision",
    customerCreditOrRefund: 0,
    jibAbsorbs: absorbed ? fromCents(absolutePerUnit * qty) : 0,
    requiresCustomerDecision: !absorbed
  };
}


/** Aggregate small lower cashier differences across all non-cancelled order lines. */
export function aggregateLowerCashierDifferences(lineDifferences) {
  if (!Array.isArray(lineDifferences)) throw new TypeError("lineDifferences must be an array");
  const totalCents = lineDifferences.reduce((sum, value, index) => {
    return sum + toCents(value, "lineDifferences[" + index + "]");
  }, 0);
  const thresholdCents = Math.round(CASHIER_DELTA_POLICY.lowerPriceRefundThresholdDh * 100);
  const creditCents = totalCents > thresholdCents ? totalCents : 0;
  return {
    totalDifference: fromCents(totalCents),
    customerCreditOrRefund: fromCents(creditCents),
    jibAbsorbs: fromCents(totalCents - creditCents)
  };
}

export const ORDER_STATUS_LABELS = Object.freeze({
  placed: "تم الطلب",
  shopping: "قيد الشراء من المتجر",
  paid_at_cashier: "تم الدفع في الكاشير",
  en_route: "في الطريق",
  delivered: "تم التسليم",
  awaiting_customer_decision: "بانتظار قرار الزبون",
  cancelled: "ملغي",
  refunded: "مسترجع"
});

const ORDER_TRANSITIONS = Object.freeze({
  placed: ["shopping", "cancelled"],
  shopping: ["paid_at_cashier", "awaiting_customer_decision", "cancelled"],
  paid_at_cashier: ["en_route", "cancelled"],
  en_route: ["delivered"],
  awaiting_customer_decision: ["shopping", "cancelled", "refunded"],
  delivered: [],
  cancelled: [],
  refunded: []
});

export function canTransitionOrder(from, to) {
  return Boolean(ORDER_TRANSITIONS[from]?.includes(to));
}

export function nextOrderStatuses(status) {
  return [...(ORDER_TRANSITIONS[status] || [])];
}

export function customerDecisionLabel(decision) {
  const labels = {
    accept_difference: "الموافقة على الفرق",
    substitute: "استبدال الصنف",
    cancel_item: "إلغاء الصنف واسترجاع قيمته"
  };
  return labels[decision] || null;
}

export function isValidSourceReference(source, observedAt, branchOrArea) {
  return Boolean(
    String(source || "").trim() &&
    observedAt &&
    !Number.isNaN(Date.parse(observedAt)) &&
    String(branchOrArea || "").trim()
  );
}
