import test from "node:test";
import assert from "node:assert/strict";
import {
  COURIER_COMPENSATION_BANDS,
  getCourierCompensation,
  parseCustomerDeliveryFee
} from "./delivery-pricing.js";

test("courier compensation preserves the agreed 10/20/25 MAD bands", () => {
  assert.equal(getCourierCompensation(0), 10);
  assert.equal(getCourierCompensation(5), 10);
  assert.equal(getCourierCompensation(5.01), 20);
  assert.equal(getCourierCompensation(13), 20);
  assert.equal(getCourierCompensation(13.01), 25);
  assert.equal(getCourierCompensation(20), 25);
  assert.equal(getCourierCompensation(30), 25);
  assert.deepEqual(COURIER_COMPENSATION_BANDS.map((band) => band.courierFee), [10, 20, 25]);
});

test("customer delivery fee is a manager-entered fixed amount, not an assumed distance tier", () => {
  assert.equal(parseCustomerDeliveryFee("0"), 0);
  assert.equal(parseCustomerDeliveryFee("0.5"), 0.5);
  assert.equal(parseCustomerDeliveryFee("12"), 12);
  assert.equal(parseCustomerDeliveryFee("22.50"), 22.5);
});

test("invalid customer delivery fee values are rejected", () => {
  for (const value of ["", " ", "-1", "NaN", "Infinity", "1.234", "abc", null]) {
    assert.throws(() => parseCustomerDeliveryFee(value), RangeError);
  }
});

test("invalid courier distances are rejected", () => {
  for (const distance of [-1, NaN, Infinity]) {
    assert.throws(() => getCourierCompensation(distance), RangeError);
  }
});
