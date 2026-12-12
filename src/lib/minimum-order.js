export const MINIMUM_ORDER_SUBTOTAL_MAD = 69;

function toMinorUnits(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError("INVALID_ORDER_SUBTOTAL");
  }
  return Math.round((amount + Number.EPSILON) * 100);
}

export function meetsMinimumOrder(subtotalMad) {
  return toMinorUnits(subtotalMad) >= MINIMUM_ORDER_SUBTOTAL_MAD * 100;
}

export function getMinimumOrderShortfall(subtotalMad) {
  const shortfall = Math.max(0, MINIMUM_ORDER_SUBTOTAL_MAD * 100 - toMinorUnits(subtotalMad));
  return Number((shortfall / 100).toFixed(2));
}
