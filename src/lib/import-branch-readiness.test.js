import test from "node:test";
import assert from "node:assert/strict";
import { getImportedBranchEvidence } from "./import-branch-readiness.js";

test("public branch listing is not operationally ready without live branch, hours, pickup and product links", () => {
  const state = getImportedBranchEvidence({
    external_key: "branch:sample",
    evidence: "Google Maps listing. Coordinates 33.8729652,-6.8507987. Public directory only; pickup and JIB partnership unverified."
  }, 0);
  assert.equal(state.isBranchRecord, true);
  assert.equal(state.coordinatesMentioned, true);
  assert.equal(state.hoursEvidence, false);
  assert.equal(state.pickupConfirmed, false);
  assert.equal(state.operationalBranchLinked, false);
  assert.equal(state.operationallyReady, false);
});

test("JIB permission to import a branch candidate is not pickup confirmation", () => {
  const state = getImportedBranchEvidence({
    external_key: "branch:sample",
    evidence: "JIB owner confirmed initial operating authorization on 2026-12-06; branch candidates remain internal-only."
  }, 3);
  assert.equal(state.ownerImportAuthorized, true);
  assert.equal(state.pickupConfirmed, false);
  assert.equal(state.operationallyReady, false);
});

test("operational readiness requires all explicit mapping and service evidence", () => {
  const state = getImportedBranchEvidence({
    external_key: "branch:sample",
    evidence: "Coordinates 33.8729652,-6.8507987. Opening hours: confirmed. Operational pickup confirmed.",
    operational_branch_id: "branch-live",
    operational_branch_status: "approved",
    operational_branch_is_open: true,
    owner_branch_mapping_approved_at: "2026-12-14T12:00:00Z",
    owner_branch_mapping_approved_by: "manager-1"
  }, 2);
  assert.equal(state.operationallyReady, true);
});

test("non-branch brand record cannot be marked branch-ready", () => {
  const state = getImportedBranchEvidence({
    external_key: "brand:sample",
    evidence: "Coordinates 33.8729652,-6.8507987. Opening hours confirmed. Pickup confirmed.",
    operational_branch_id: "branch-live",
    operational_branch_status: "approved",
    operational_branch_is_open: true,
    owner_branch_mapping_approved_at: "2026-12-14T12:00:00Z",
    owner_branch_mapping_approved_by: "manager-1"
  }, 2);
  assert.equal(state.isBranchRecord, false);
  assert.equal(state.operationallyReady, false);
});
