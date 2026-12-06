import test from "node:test";
import assert from "node:assert/strict";
import { shouldTrackCourierLocation } from "./courier-tracking.js";

test("approved courier is tracked throughout an authenticated session while online", () => {
  assert.equal(shouldTrackCourierLocation({ role: "courier", userId: "courier-1", isApproved: true }), true);
});

test("approved courier remains tracked while offline; dispatch availability is separate", () => {
  assert.equal(shouldTrackCourierLocation({ role: "courier", userId: "courier-1", isApproved: true, isOnline: false }), true);
});

test("logged-out, unapproved, or non-courier accounts are not tracked", () => {
  assert.equal(shouldTrackCourierLocation({ role: "courier", userId: "", isApproved: true }), false);
  assert.equal(shouldTrackCourierLocation({ role: "courier", userId: "courier-1", isApproved: false }), false);
  assert.equal(shouldTrackCourierLocation({ role: "customer", userId: "customer-1", isApproved: true }), false);
});
