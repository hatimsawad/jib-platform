/**
 * Readiness hints derived only from imported branch evidence.
 * Public directory presence and owner permission to import are never treated
 * as proof of merchant pickup, opening hours, operational mapping or delivery readiness.
 */
export function getImportedBranchEvidence(store = {}, linkedProductCount = 0) {
  const externalKey = String(store.external_key || "");
  const evidence = String(store.evidence || "");
  const isBranchRecord = externalKey.startsWith("branch:");
  const coordinatesMentioned = /coordinates?\\s+\\d{2}\\.\\d+\\s*[, ]\\s*-?\\d{2}\\.\\d+/i.test(evidence);
  const hoursEvidence = /(opening hours|business hours|hours confirmed|hours:|ساعات العمل|أوقات العمل)/i.test(evidence);
  const pickupUnconfirmed = /(pickup|operational pickup).{0,100}(not confirmed|unverified|requires separate confirmation|remain unverified)/i.test(evidence);
  const pickupConfirmed = /(pickup|operational pickup).{0,60}(confirmed|authorized)/i.test(evidence) && !pickupUnconfirmed;
  const ownerImportAuthorized = /JIB owner confirmed initial operating authorization/i.test(evidence);
  const operationalBranchLinked = Boolean(store.operational_branch_id);
  const operationalBranchApproved = store.operational_branch_status === "approved" &&
    store.operational_branch_is_open === true &&
    Boolean(store.owner_branch_mapping_approved_at && store.owner_branch_mapping_approved_by);
  const productCount = Number.isFinite(Number(linkedProductCount)) ? Math.max(0, Number(linkedProductCount)) : 0;

  return {
    isBranchRecord,
    coordinatesMentioned,
    hoursEvidence,
    pickupUnconfirmed,
    pickupConfirmed,
    ownerImportAuthorized,
    operationalBranchLinked,
    productCount,
    operationallyReady: isBranchRecord && operationalBranchLinked && operationalBranchApproved &&
      coordinatesMentioned && hoursEvidence && pickupConfirmed && productCount > 0
  };
}
