import test from "node:test";
import assert from "node:assert/strict";
import { resolveWorkspace } from "./workspaces.js";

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
