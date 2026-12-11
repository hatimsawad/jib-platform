import test from "node:test";
import assert from "node:assert/strict";
import {
  filterPilotCatalogProducts,
  filterPilotCatalogStores,
  isPilotCatalogProductVisible,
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

test("import authorization alone never makes a source listing customer-visible", () => {
  assert.equal(isPilotCatalogStoreVisible({partnership_status:"authorized",coverage_status:"verified_listing"}), false);
  assert.equal(filterPilotCatalogStores([{id:"x",partnership_status:"authorized"}]).length, 0);
});

test("a customer-visible imported brand requires an owner-approved open operational branch mapping", () => {
  assert.equal(isPilotCatalogStoreVisible(approvedStore), true);
  assert.equal(isPilotCatalogStoreVisible({...approvedStore,operational_branch_is_open:false}), false);
  assert.equal(isPilotCatalogStoreVisible({...approvedStore,owner_branch_mapping_approved_by:null}), false);
});

test("reference prices and unapproved product mappings are not customer-visible", () => {
  assert.equal(isPilotCatalogProductVisible({price_source_status:"public_listing",observed_price_mad:49}), false);
  assert.equal(isPilotCatalogProductVisible({...approvedProduct,owner_price_approved_by:null}), false);
  assert.equal(isPilotCatalogProductVisible({...approvedProduct,owner_approved_unit_price_mad:0}), false);
});

test("customer catalogue product requires owner-approved operational product and price", () => {
  assert.equal(isPilotCatalogProductVisible(approvedProduct), true);
  assert.equal(filterPilotCatalogProducts([{id:"unverified"},{...approvedProduct}]).length, 1);
});
