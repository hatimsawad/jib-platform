import test from "node:test";
import assert from "node:assert/strict";
import { getOrderProgress, ORDER_PROGRESS_STEPS } from "./order-tracking.js";

test("order progress follows the customer delivery lifecycle", () => {
  for (const [index, step] of ORDER_PROGRESS_STEPS.entries()) {
    const progress = getOrderProgress(step.status);
    assert.equal(progress.cancelled, false);
    assert.equal(progress.currentIndex, index);
    assert.equal(progress.currentStep.status, step.status);
  }
});

test("cancelled orders are not shown as delivered", () => {
  assert.deepEqual(getOrderProgress("cancelled"), {
    cancelled: true,
    currentIndex: -1,
    currentStep: null
  });
});

test("unknown order states do not invent a progress stage", () => {
  assert.deepEqual(getOrderProgress("unexpected"), {
    cancelled: false,
    currentIndex: -1,
    currentStep: null
  });
});
