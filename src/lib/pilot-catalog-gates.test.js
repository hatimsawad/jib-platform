import test from "node:test";
import assert from "node:assert/strict";
import {
  filterPilotCatalogDirectoryProducts,
  filterPilotCatalogProducts,
  filterPilotCatalogStores,
  isPilotCatalogProductVisible,
  isPilotCatalogStoreOrderable,
  isPilotCatalogStoreVisible
} from "./pilot-catalog-gates.js";

const approvedStore = {
  operational_branch_id: "branch-1",
  operational_branch_status: "approved",
  operational_branch_is_open: true,
  owner_branch_mapping_approved_at: "2026-12-11T10:00:00Z",
  owner_branch_mapping_approved_by: "admin-1"
};

const approvedProduct = {
  operational_branch_id: "branch-1",
  operational_product_id: "product-1",
  operational_branch_status: "approved",
  operational_product_status: "approved",
  operational_product_is_available: true,
  owner_product_mapping_approved_at: "2026-12-11T10:00:00Z",
  owner_product_mapping_approved_by: "admin-1",
  owner_price_approved_at: "2026-12-11T10:00:00Z",
  owner_price_approved_by: "admin-1",
  owner_approved_unit_price_mad: 49
};

test("Manager-approved directory brands are visible without an operational branch mapping", () => {
  const brand = { id:"brand-1", approval_status:"approved_for_import", listing_type:"brand_listing" };
  assert.equal(isPilotCatalogStoreVisible(brand), true);
  assert.equal(isPilotCatalogStoreOrderable(brand), false);
  assert.equal(filterPilotCatalogStores([brand]).length, 1);
  assert.equal(filterPilotCatalogStores([brand])[0].is_orderable, false);
});

test("explicitly pending or rejected directory brands stay hidden", () => {
  assert.equal(isPilotCatalogStoreVisible({approval_status:"pending"}), false);
  assert.equal(isPilotCatalogStoreVisible({approval_status:"rejected"}), false);
  assert.equal(filterPilotCatalogStores([{id:"pending",approval_status:"pending"}]).length, 0);
});

test("only an owner-approved open operational branch makes a directory brand orderable", () => {
  assert.equal(isPilotCatalogStoreOrderable(approvedStore), true);
  assert.equal(isPilotCatalogStoreOrderable({...approvedStore,operational_branch_is_open:false}), false);
  assert.equal(isPilotCatalogStoreOrderable({...approvedStore,owner_branch_mapping_approved_by:null}), false);
});

test("reference prices and unapproved product mappings are not customer-visible", () => {
  assert.equal(isPilotCatalogProductVisible({price_source_status:"public_listing",observed_price_mad:49}), false);
  assert.equal(isPilotCatalogProductVisible({...approvedProduct,owner_price_approved_by:null}), false);
  assert.equal(isPilotCatalogProductVisible({...approvedProduct,owner_approved_unit_price_mad:0}), false);
});

test("approved import products remain browseable while operational orderability stays gated", () => {
  const rows = [
    { id:"public-row", approval_status:"approved_for_import", price_source_status:"public_listing", jib_price_mad:49 },
    { id:"pending-row", approval_status:"pending", price_source_status:"public_listing", jib_price_mad:20 },
    { id:"operational-row", ...approvedProduct }
  ];
  const visible = filterPilotCatalogDirectoryProducts(rows);
  assert.deepEqual(visible.map(row=>row.id), ["public-row","operational-row"]);
  assert.equal(visible[0].is_orderable, false);
  assert.equal(visible[1].is_orderable, true);
});

test("customer catalogue product requires owner-approved operational product and price", () => {
  assert.equal(isPilotCatalogProductVisible(approvedProduct), true);
  assert.equal(filterPilotCatalogProducts([{id:"unverified"},{...approvedProduct}]).length, 1);
});
