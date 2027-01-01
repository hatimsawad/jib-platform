import test from "node:test";
import assert from "node:assert/strict";
import {
  isRabatCity,
  isEligibleCatalogBranch,
  selectNearestCatalogBranch,
  selectNearestOperationalBranch
} from "../src/lib/catalogBranchSelection.js";

const catalogBranch = (overrides = {}) => ({
  id: "branch-rabat",
  branch_type: "physical",
  city: "Rabat",
  has_confirmed_location: true,
  is_orderable: true,
  distanceKm: 2,
  ...overrides
});

test("Rabat is accepted but Salé and the regional label are not", () => {
  assert.equal(isRabatCity("Rabat"), true);
  assert.equal(isRabatCity("الرباط"), true);
  assert.equal(isRabatCity("  RÁBAT  "), true);
  assert.equal(isRabatCity("Rabat Centre"), false);
  assert.equal(isRabatCity("Salé"), false);
  assert.equal(isRabatCity("Rabat-Salé-Kénitra"), false);
});

test("catalog branch must be physical, confirmed, ready, and in Rabat", () => {
  assert.equal(isEligibleCatalogBranch(catalogBranch()), true);
  assert.equal(isEligibleCatalogBranch(catalogBranch({ city: "Salé" })), false);
  assert.equal(isEligibleCatalogBranch(catalogBranch({ branch_type: "online_only" })), false);
  assert.equal(isEligibleCatalogBranch(catalogBranch({ is_orderable: false })), false);
  assert.equal(isEligibleCatalogBranch(catalogBranch({ has_confirmed_location: false })), false);
  assert.equal(isEligibleCatalogBranch(catalogBranch({ has_confirmed_location: false })), false);
  assert.equal(isEligibleCatalogBranch(catalogBranch({ distanceKm: null })), true);
});

test("nearest eligible catalog branch is chosen and no fallback is invented", () => {
  const nearest = catalogBranch({ id: "near", distanceKm: 0.8 });
  const farther = catalogBranch({ id: "far", distanceKm: 2.4 });
  const notReady = catalogBranch({ id: "not-ready", distanceKm: 0.1, is_orderable: false });
  assert.equal(selectNearestCatalogBranch([farther, notReady, nearest])?.id, "near");
  assert.equal(selectNearestCatalogBranch([notReady]), null);
  assert.equal(selectNearestCatalogBranch([catalogBranch({ distanceKm: null })]), null);
});

test("operational branch selection requires open status and verified products", () => {
  const farOpen = { id: "far-open", city: "Rabat", has_confirmed_location: true, is_open: true, has_verified_products: true, distanceKm: 4 };
  const nearClosed = { id: "near-closed", city: "Rabat", has_confirmed_location: true, is_open: false, has_verified_products: true, distanceKm: 0.4 };
  const nearUnverified = { id: "near-unverified", city: "Rabat", has_confirmed_location: true, is_open: true, has_verified_products: false, distanceKm: 0.2 };
  const nearOpen = { id: "near-open", city: "Rabat", has_confirmed_location: true, is_open_now: true, has_verified_products: true, distanceKm: 1 };
  assert.equal(selectNearestOperationalBranch([farOpen, nearClosed, nearUnverified, nearOpen])?.id, "near-open");
  assert.equal(selectNearestOperationalBranch([nearClosed, nearUnverified]), null);
  assert.equal(selectNearestOperationalBranch([{ ...nearOpen, city: "Salé" }]), null);
  assert.equal(selectNearestOperationalBranch([{ ...nearOpen, distanceKm: null }]), null);
  assert.equal(selectNearestOperationalBranch([{ ...nearOpen, has_confirmed_location: false }]), null);
});
