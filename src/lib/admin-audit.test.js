import test from "node:test";
import assert from "node:assert/strict";
import { describeAuditAction, describeAuditEntity, formatAuditState } from "./admin-audit.js";

test("manager audit entries use readable Arabic action and entity labels", () => {
  assert.equal(describeAuditAction("update"), "تعديل");
  assert.equal(describeAuditEntity("catalog_import_products"), "منتج في دليل العلامات");
  assert.equal(describeAuditEntity("unknown_table"), "unknown_table");
});

test("manager audit state formatting only renders supplied safe fields", () => {
  assert.equal(
    formatAuditState({ status: "approved", is_open: true, price_mad: 48 }),
    "الحالة: approved · حالة الفتح: نعم · السعر: 48"
  );
  assert.equal(formatAuditState(null), "—");
  assert.equal(formatAuditState({}), "—");
});
