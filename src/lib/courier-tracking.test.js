import test from "node:test";
import assert from "node:assert/strict";
import { shouldTrackCourierLocation } from "./courier-tracking.js";

test("location tracking starts only for an approved courier on an active shift", () => {
  assert.equal(shouldTrackCourierLocation({
    role: "courier", userId: "courier-1", isApproved: true, isOnline: true
  }), true);
});

test("location tracking stops when an approved courier ends the shift", () => {
  assert.equal(shouldTrackCourierLocation({
    role: "courier", userId: "courier-1", isApproved: true, isOnline: false
  }), false);
});

test("offline or missing shift state never starts location tracking", () => {
  assert.equal(shouldTrackCourierLocation({
    role: "courier", userId: "courier-1", isApproved: true
  }), false);
  assert.equal(shouldTrackCourierLocation({
    role: "courier", userId: "courier-1", isApproved: false, isOnline: true
  }), false);
  assert.equal(shouldTrackCourierLocation({
    role: "customer", userId: "customer-1", isApproved: true, isOnline: true
  }), false);
  assert.equal(shouldTrackCourierLocation({
    role: "courier", userId: "", isApproved: true, isOnline: true
  }), false);
  assert.equal(shouldTrackCourierLocation({
    role: "courier", userId: "   ", isApproved: true, isOnline: true
  }), false);
});
