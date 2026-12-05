import test from "node:test";
import assert from "node:assert/strict";
import { createSingleFlight } from "./single-flight.js";

test("single-flight runs one task for 3000 simultaneous submit attempts", async () => {
  const runOnce = createSingleFlight();
  let executions = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });

  const attempts = Array.from({ length: 3000 }, () =>
    runOnce(async () => {
      executions += 1;
      await gate;
      return "order-created";
    })
  );

  await Promise.resolve();
  assert.equal(executions, 1);
  release();
  const results = await Promise.all(attempts);
  assert.equal(new Set(results).size, 1);
  assert.equal(results[0], "order-created");
  assert.equal(executions, 1);
});

test("single-flight allows a new task after the previous one completes", async () => {
  const runOnce = createSingleFlight();
  let executions = 0;
  const first = await runOnce(async () => ++executions);
  const second = await runOnce(async () => ++executions);
  assert.equal(first, 1);
  assert.equal(second, 2);
});

test("single-flight releases its lock after a failed task", async () => {
  const runOnce = createSingleFlight();
  let executions = 0;
  await assert.rejects(runOnce(async () => {
    executions += 1;
    throw new Error("simulated network error");
  }), /simulated network error/);
  const result = await runOnce(async () => {
    executions += 1;
    return "retry";
  });
  assert.equal(result, "retry");
  assert.equal(executions, 2);
});
