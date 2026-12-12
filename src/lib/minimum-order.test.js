import test from "node:test";
import assert from "node:assert/strict";
import {
  MINIMUM_ORDER_SUBTOTAL_MAD,
  getMinimumOrderShortfall,
  meetsMinimumOrder,
} from "./minimum-order.js";

test("JIB minimum customer purchase is exactly 69 MAD", () => {
  assert.equal(MINIMUM_ORDER_SUBTOTAL_MAD, 69);
});

test("rejects a product subtotal below 69 MAD", () => {
  assert.equal(meetsMinimumOrder(68.99), false);
  assert.equal(getMinimumOrderShortfall(68.99), 0.01);
  assert.equal(meetsMinimumOrder(35), false);
  assert.equal(getMinimumOrderShortfall(35), 34);
});

test("accepts exactly 69 MAD and any greater subtotal", () => {
  assert.equal(meetsMinimumOrder(69), true);
  assert.equal(getMinimumOrderShortfall(69), 0);
  assert.equal(meetsMinimumOrder(69.01), true);
  assert.equal(meetsMinimumOrder(100), true);
});

test("rejects invalid negative and non-finite subtotals", () => {
  for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY, "not-a-price"]) {
    assert.throws(() => meetsMinimumOrder(value), { name: "RangeError" });
    assert.throws(() => getMinimumOrderShortfall(value), { name: "RangeError" });
  }
});
