/**
 * Pilot visibility gates for the imported catalogue.
 *
 * A source-directory approval is not an operational branch approval.
 * Imported catalogue records become customer-visible only after a JIB owner
 * approves their mapping to a real, approved and open operational branch.
 * Products additionally require an approved operational product and an
 * explicitly owner-approved branch price.
 */
export function isPilotCatalogStoreVisible(store = {}) {
  return Boolean(
    store.operational_branch_id &&
    store.operational_branch_status === "approved" &&
    store.operational_branch_is_open === true &&
    store.owner_branch_mapping_approved_at &&
    store.owner_branch_mapping_approved_by
  );
}

export function isPilotCatalogProductVisible(product = {}) {
  const approvedPrice = Number(product.owner_approved_unit_price_mad);
  return Boolean(
    product.operational_branch_id &&
    product.operational_product_id &&
    product.operational_branch_status === "approved" &&
    product.operational_product_status === "approved" &&
    product.operational_product_is_available === true &&
    product.owner_product_mapping_approved_at &&
    product.owner_product_mapping_approved_by &&
    product.owner_price_approved_at &&
    product.owner_price_approved_by &&
    Number.isFinite(approvedPrice) &&
    approvedPrice > 0
  );
}

export function filterPilotCatalogStores(stores = []) {
  return (Array.isArray(stores) ? stores : []).filter(isPilotCatalogStoreVisible);
}

export function filterPilotCatalogProducts(products = []) {
  return (Array.isArray(products) ? products : []).filter(isPilotCatalogProductVisible);
}

export function getCatalogRelationshipLabel() {
  return "فرع تشغيلي معتمد ومربوط من إدارة JIB";
}
