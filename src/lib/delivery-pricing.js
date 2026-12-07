const CUSTOMER_DELIVERY_FEE_BANDS = Object.freeze([
  { label: "حتى 5 كم", maxKm: 5, customerFee: 12 },
  { label: "أكثر من 5 إلى 13 كم", maxKm: 13, customerFee: 22 },
  { label: "أكثر من 13 إلى 20 كم", maxKm: 20, customerFee: 30 },
  { label: "أكثر من 20 كم", maxKm: Infinity, customerFee: 50 },
]);

export { CUSTOMER_DELIVERY_FEE_BANDS };

export const COURIER_COMPENSATION_BANDS = Object.freeze([
  { label: "حتى 5 كم", maxKm: 5, courierFee: 10 },
  { label: "أكثر من 5 إلى 13 كم", maxKm: 13, courierFee: 20 },
  { label: "أكثر من 13 كم", maxKm: Infinity, courierFee: 25 },
]);

function parseDistanceKm(distanceKm) {
  if (distanceKm === null || distanceKm === undefined || (typeof distanceKm === "string" && !distanceKm.trim())) {
    throw new RangeError("INVALID_DISTANCE");
  }
  const distance = Number(distanceKm);
  if (!Number.isFinite(distance) || distance < 0) {
    throw new RangeError("INVALID_DISTANCE");
  }
  return distance;
}

export function getCustomerDeliveryFee(distanceKm) {
  const distance = parseDistanceKm(distanceKm);
  return CUSTOMER_DELIVERY_FEE_BANDS.find((band) => distance <= band.maxKm).customerFee;
}

export function getCourierCompensation(distanceKm) {
  const distance = parseDistanceKm(distanceKm);
  return COURIER_COMPENSATION_BANDS.find((band) => distance <= band.maxKm).courierFee;
}
