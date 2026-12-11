import test from "node:test";
import assert from "node:assert/strict";
import { canManageStoreCatalog, getWorkspaceRecoveryPath, isValidContactPhone, resolveWorkspace } from "./workspaces.js";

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

test("merchant catalogue editing requires an approved store", () => {
  assert.equal(canManageStoreCatalog("approved"), true);
  assert.equal(canManageStoreCatalog("pending"), false);
  assert.equal(canManageStoreCatalog("rejected"), false);
  assert.equal(canManageStoreCatalog("suspended"), false);
});

test("customer contact phone accepts common Moroccan and international formats", () => {
  assert.equal(isValidContactPhone("+212 6 12 34 56 78"), true);
  assert.equal(isValidContactPhone("0612345678"), true);
  assert.equal(isValidContactPhone("123"), false);
  assert.equal(isValidContactPhone("phone-number"), false);
  assert.equal(isValidContactPhone(""), false);
});

test("native app build selects its configured workspace regardless of web route", () => {
  assert.equal(resolveWorkspace("/", "customer"), "customer");
  assert.equal(resolveWorkspace("/", "merchant"), "merchant");
  assert.equal(resolveWorkspace("/", "courier"), "courier");
  assert.equal(resolveWorkspace("/", "manager"), "manager");
  assert.equal(resolveWorkspace("/manager", "courier"), "courier");
});

test("unsupported native workspace falls back to the requested web route", () => {
  assert.equal(resolveWorkspace("/manager", "manager"), "manager");
  assert.equal(resolveWorkspace("/merchant", "unknown"), "merchant");
});
