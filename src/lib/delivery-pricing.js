export const DELIVERY_PRICING_TIERS = [
  { label: "حتى 5 كم", maxKm: 5, customerFee: 12, courierFee: 10 },
  { label: "أكثر من 5 إلى 13 كم", maxKm: 13, customerFee: 22, courierFee: 20 },
  { label: "أكثر من 13 إلى 20 كم", maxKm: 20, customerFee: 30, courierFee: 25 },
  { label: "أكثر من 20 كم", maxKm: Infinity, customerFee: 50, courierFee: 25 },
];
export function getCustomerDeliveryFee(distanceKm) {
  const d=Number(distanceKm);
  if(!Number.isFinite(d)||d<0)throw new RangeError("INVALID_DISTANCE");
  return DELIVERY_PRICING_TIERS.find(t=>d<=t.maxKm).customerFee;
}
export function getCourierCompensation(distanceKm) {
  const d=Number(distanceKm);
  if(!Number.isFinite(d)||d<0)throw new RangeError("INVALID_DISTANCE");
  if(d<=5)return 10;if(d<=13)return 20;return 25;
}
