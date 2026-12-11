import test from "node:test";
import assert from "node:assert/strict";
import * as pricing from "./delivery-pricing.js";

test("customer delivery fee follows the approved straight-line distance tiers", () => {
  const cases = [
    [0, 12],
    [5, 12],
    [5.01, 22],
    [13, 22],
    [13.01, 30],
    [20, 30],
    [20.01, 50],
  ];

  for (const [distanceKm, expectedFee] of cases) {
    assert.equal(pricing.getCustomerDeliveryFee(distanceKm), expectedFee);
  }
});

test("customer delivery fee rejects missing, negative, non-finite and malformed distances", () => {
  for (const distanceKm of [null, undefined, "", "abc", -0.01, NaN, Infinity, -Infinity]) {
    assert.throws(() => pricing.getCustomerDeliveryFee(distanceKm), RangeError);
  }
});

test("customer delivery fee remains separate from courier compensation", () => {
  assert.equal(pricing.getCustomerDeliveryFee(5), 12);
  assert.equal(pricing.getCourierCompensation(5), 10);
  assert.equal(pricing.getCustomerDeliveryFee(5.01), 22);
  assert.equal(pricing.getCourierCompensation(5.01), 20);
  assert.equal(pricing.getCustomerDeliveryFee(13.01), 30);
  assert.equal(pricing.getCourierCompensation(13.01), 25);
  assert.equal(pricing.getCustomerDeliveryFee(20.01), 50);
  assert.equal(pricing.getCourierCompensation(20.01), 25);
});

test("courier compensation preserves the agreed 10/20/25 MAD bands", () => {
  assert.equal(pricing.getCourierCompensation(0), 10);
  assert.equal(pricing.getCourierCompensation(5), 10);
  assert.equal(pricing.getCourierCompensation(5.01), 20);
  assert.equal(pricing.getCourierCompensation(13), 20);
  assert.equal(pricing.getCourierCompensation(13.01), 25);
  assert.equal(pricing.getCourierCompensation(20), 25);
  assert.equal(pricing.getCourierCompensation(30), 25);
});

test("invalid courier distances are rejected", () => {
  for (const distanceKm of [null, undefined, "", "abc", -1, NaN, Infinity, -Infinity]) {
    assert.throws(() => pricing.getCourierCompensation(distanceKm), RangeError);
  }
});
