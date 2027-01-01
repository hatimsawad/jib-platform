function distanceValue(branch) {
  const raw = branch?.distanceKm ?? branch?.distance_km;
  if (raw === null || raw === undefined || String(raw).trim() === "") return Number.POSITIVE_INFINITY;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : Number.POSITIVE_INFINITY;
}

export function isRabatCity(value) {
  const city = String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .trim().toLocaleLowerCase().replace(/[\s_-]+/g, "");
  return city === "rabat" || city === "الرباط";
}

export function isRabatBranch(branch) {
  return isRabatCity(branch?.city ?? branch?.branch_city);
}

export function isEligibleCatalogBranch(branch) {
  return Boolean(branch
    && branch.branch_type === "physical"
    && isRabatBranch(branch)
    && branch.is_orderable === true
    && branch.has_confirmed_location === true
    && hasMeasuredDistance(branch));
}

function nearestByDistance(branches) {
  return [...(branches || [])].sort((a, b) => {
    const distanceDifference = distanceValue(a) - distanceValue(b);
    if (Number.isFinite(distanceDifference) && distanceDifference !== 0) return distanceDifference;
    return String(a?.id ?? "").localeCompare(String(b?.id ?? ""));
  })[0] || null;
}

function hasMeasuredDistance(branch) {
  return Number.isFinite(distanceValue(branch));
}

export function selectNearestCatalogBranch(branches) {
  return nearestByDistance((branches || []).filter(branch =>
    isEligibleCatalogBranch(branch) && hasMeasuredDistance(branch)
  ));
}

export function selectNearestOperationalBranch(branches) {
  return nearestByDistance((branches || []).filter(branch =>
    isRabatBranch(branch)
    && (branch?.is_open_now === true || branch?.is_open === true)
    && branch?.has_verified_products === true
    && branch?.has_confirmed_location === true
    && hasMeasuredDistance(branch)
  ));
}
