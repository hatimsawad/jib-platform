import test from "node:test";
import assert from "node:assert/strict";
import {
  clearOrderRequestId,
  fingerprintOrderRequest,
  getOrCreateOrderRequestId
} from "./order-idempotency.js";

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

const payload = {
  user_id: "user-a",
  branch_id: "branch-a",
  delivery_address: "Rabat, test address 123",
  customer_phone: "+212600000000",
  customer_latitude: 34.02,
  customer_longitude: -6.84,
  expected_delivery_fee: 8,
  items: [{ product_id: "product-a", quantity: 2, expected_price_mad: 35, option_ids: ["b", "a"] }]
};
const firstId = "123e4567-e89b-42d3-a456-426614174000";
const secondId = "123e4567-e89b-42d3-a456-426614174001";

test("same order payload reuses its persisted request key after a retry", () => {
  const storage = new MemoryStorage();
  assert.equal(getOrCreateOrderRequestId(storage, payload, () => firstId), firstId);
  assert.equal(getOrCreateOrderRequestId(storage, payload, () => secondId), firstId);
});

test("changed order details receive a new request key", () => {
  const storage = new MemoryStorage();
  getOrCreateOrderRequestId(storage, payload, () => firstId);
  assert.equal(
    getOrCreateOrderRequestId(storage, { ...payload, delivery_address: "Different address 456" }, () => secondId),
    secondId
  );
});

test("fingerprint ignores option ordering but changes for different selections", () => {
  const reversed = { ...payload, items: [{ ...payload.items[0], option_ids: ["a", "b"] }] };
  const changed = { ...payload, items: [{ ...payload.items[0], option_ids: ["a", "c"] }] };
  assert.equal(fingerprintOrderRequest(payload), fingerprintOrderRequest(reversed));
  assert.notEqual(fingerprintOrderRequest(payload), fingerprintOrderRequest(changed));
});

test("clearing a completed request never removes a newer request key", () => {
  const storage = new MemoryStorage();
  getOrCreateOrderRequestId(storage, payload, () => firstId);
  getOrCreateOrderRequestId(storage, { ...payload, customer_phone: "+212611111111" }, () => secondId);
  assert.equal(clearOrderRequestId(storage, firstId), false);
  assert.equal(getOrCreateOrderRequestId(storage, { ...payload, customer_phone: "+212611111111" }, () => firstId), secondId);
  assert.equal(clearOrderRequestId(storage, secondId), true);
});

test("storage failures do not prevent creation of an in-memory request key", () => {
  const brokenStorage = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); }
  };
  assert.equal(getOrCreateOrderRequestId(brokenStorage, payload, () => firstId), firstId);
});

test("3000 deterministic checkout retries reuse one key and rotate only when the order changes", () => {
  const makeId = (scenario, version) =>
    `00000000-0000-4000-8000-${(scenario * 10 + version).toString(16).padStart(12, "0")}`;
  for (let scenario = 0; scenario < 3000; scenario += 1) {
    const storage = new MemoryStorage();
    const scenarioPayload = {
      ...payload,
      user_id: `user-${scenario}`,
      branch_id: `branch-${scenario % 17}`,
      items: [{
        product_id: `product-${scenario % 31}`,
        quantity: 1 + (scenario % 5),
        expected_price_mad: 10 + (scenario % 200),
        option_ids: [`option-${scenario % 7}`]
      }]
    };
    const first = getOrCreateOrderRequestId(storage, scenarioPayload, () => makeId(scenario, 1));
    const retry = getOrCreateOrderRequestId(storage, scenarioPayload, () => makeId(scenario, 2));
    assert.equal(retry, first, `retry key, scenario ${scenario}`);

    const changedPayload = { ...scenarioPayload, delivery_address: `changed address ${scenario}` };
    const changed = getOrCreateOrderRequestId(storage, changedPayload, () => makeId(scenario, 3));
    assert.notEqual(changed, first, `changed payload key, scenario ${scenario}`);
    assert.equal(
      getOrCreateOrderRequestId(storage, changedPayload, () => makeId(scenario, 4)),
      changed,
      `changed payload retry key, scenario ${scenario}`
    );
  }
});
