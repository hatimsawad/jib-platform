import test from "node:test";
import assert from "node:assert/strict";
import { getWorkspaceRecoveryPath, resolveWorkspace } from "./workspaces.js";

test("customer workspace is the root route", () => {
  assert.equal(resolveWorkspace("/"), "customer");
});

test("each operational workspace has a dedicated route", () => {
  assert.equal(resolveWorkspace("/manager"), "manager");
  assert.equal(resolveWorkspace("/merchant"), "merchant");
  assert.equal(resolveWorkspace("/courier"), "courier");
});

test("trailing slashes do not change workspace identity", () => {
  assert.equal(resolveWorkspace("/manager/"), "manager");
  assert.equal(resolveWorkspace("/merchant///"), "merchant");
  assert.equal(resolveWorkspace("/courier/"), "courier");
});

test("unknown paths safely fall back to the customer entry", () => {
  assert.equal(resolveWorkspace("/unknown"), "customer");
});

test("password recovery returns to the originating workspace", () => {
  assert.equal(getWorkspaceRecoveryPath("customer"), "/");
  assert.equal(getWorkspaceRecoveryPath("manager"), "/manager");
  assert.equal(getWorkspaceRecoveryPath("merchant"), "/merchant");
  assert.equal(getWorkspaceRecoveryPath("courier"), "/courier");
});

import { canManageStoreCatalog } from "./workspaces.js";

test("merchant catalogue editing requires an approved store", () => {
  assert.equal(canManageStoreCatalog("approved"), true);
  assert.equal(canManageStoreCatalog("pending"), false);
  assert.equal(canManageStoreCatalog("rejected"), false);
  assert.equal(canManageStoreCatalog("suspended"), false);
});
