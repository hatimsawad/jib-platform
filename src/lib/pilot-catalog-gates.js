/**
 * Customer-facing directory visibility gates.
 * The public customer_catalog_stores view is the database boundary: it must
 * return only records approved by JIB Manager. This client gate keeps an
 * explicitly pending/rejected record hidden if a future view exposes status.
 * Directory visibility is separate from operational orderability.
 */
export function isPilotCatalogStoreVisible(store = {}) {
  const status = store.approval_status;
  return status == null || status === "approved_for_import";
}

export function isPilotCatalogStoreOrderable(store = {}) {
  return Boolean(
    store.operational_branch_id &&
    store.operational_branch_status === "approved" &&
    store.operational_branch_is_open === true &&
    store.owner_branch_mapping_approved_at &&
    store.owner_branch_mapping_approved_by
  );
}

export function isPilotCatalogProductOrderable(product = {}) {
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

export function isPilotCatalogProductVisible(product = {}) {
  return isPilotCatalogProductOrderable(product);
}

export function filterPilotCatalogStores(stores = []) {
  return (Array.isArray(stores) ? stores : [])
    .filter(isPilotCatalogStoreVisible)
    .map(store => ({ ...store, is_orderable: isPilotCatalogStoreOrderable(store) }));
}

// Customer directory visibility is distinct from orderability. The backing view exposes
// only manager-approved import rows; these can be browsed with public-listing prices,
// but cannot be purchased until a branch/product/price mapping is approved.
export function filterPilotCatalogDirectoryProducts(products = []) {
  return (Array.isArray(products) ? products : [])
    .filter(product => product.approval_status == null || product.approval_status === "approved_for_import")
    .map(product => ({ ...product, is_orderable: isPilotCatalogProductOrderable(product) }));
}

export function filterPilotCatalogProducts(products = []) {
  return (Array.isArray(products) ? products : []).filter(isPilotCatalogProductOrderable);
}
