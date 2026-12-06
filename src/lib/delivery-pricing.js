export const COURIER_COMPENSATION_BANDS = Object.freeze([
  { label: "حتى 5 كم", maxKm: 5, courierFee: 10 },
  { label: "أكثر من 5 إلى 13 كم", maxKm: 13, courierFee: 20 },
  { label: "أكثر من 13 كم", maxKm: Infinity, courierFee: 25 },
]);

export function parseCustomerDeliveryFee(value) {
  const raw = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) {
    throw new RangeError("INVALID_CUSTOMER_DELIVERY_FEE");
  }
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError("INVALID_CUSTOMER_DELIVERY_FEE");
  }
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function getCourierCompensation(distanceKm) {
  const distance = Number(distanceKm);
  if (!Number.isFinite(distance) || distance < 0) {
    throw new RangeError("INVALID_DISTANCE");
  }
  return COURIER_COMPENSATION_BANDS.find((band) => distance <= band.maxKm).courierFee;
}
