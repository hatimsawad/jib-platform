import test from "node:test";
import assert from "node:assert/strict";
import { canVerifyImageRights, isHttpsEvidenceUrl } from "./image-rights.js";

test("accepts HTTPS links as image and permission evidence", () => {
  assert.equal(isHttpsEvidenceUrl("https://merchant.example/permission.pdf"), true);
  assert.equal(canVerifyImageRights({
    imageUrl: "https://cdn.example/product.jpg",
    evidenceUrl: "https://merchant.example/permission.pdf"
  }), true);
});

test("rejects non-HTTPS, malformed, missing and unsupported image-rights evidence", () => {
  for (const value of [null, undefined, "", "not-a-url", "http://merchant.example/permission.pdf", "javascript:alert(1)", "ftp://merchant.example/permission.pdf"]) {
    assert.equal(isHttpsEvidenceUrl(value), false);
  }
  assert.equal(canVerifyImageRights({ imageUrl: "http://cdn.example/item.jpg", evidenceUrl: "https://merchant.example/proof" }), false);
  assert.equal(canVerifyImageRights({ imageUrl: "https://cdn.example/item.jpg", evidenceUrl: "http://merchant.example/proof" }), false);
  assert.equal(canVerifyImageRights({ imageUrl: null, evidenceUrl: "https://merchant.example/proof" }), false);
});
