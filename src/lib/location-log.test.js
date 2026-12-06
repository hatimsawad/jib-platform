import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCourierLocationEventId,
  ensureLocationLogOwner,
  syncFailedLocationLog
} from "./location-log.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}

test("native event IDs are stable and include timestamp and rounded coordinates", () => {
  assert.equal(
    buildCourierLocationEventId({ time: 1796475000123, latitude: 33.9716, longitude: -6.8498 }),
    "1796475000123:33.971600:-6.849800"
  );
  assert.throws(() => buildCourierLocationEventId({ time: 0, latitude: 33, longitude: -6 }),
    /INVALID_LOCATION_LOG_ENTRY/);
});

test("a new courier can claim an empty local location log", async () => {
  const storage = memoryStorage();
  await ensureLocationLogOwner({
    courierId: "courier-a",
    getLocationLog: async () => ({ entries: [] }),
    storage
  });
  assert.equal(storage.getItem("jib-location-log-owner-v1"), "courier-a");
});

test("a courier cannot claim another courier's unsent location history", async () => {
  const storage = memoryStorage({ "jib-location-log-owner-v1": "courier-a" });
  await assert.rejects(
    ensureLocationLogOwner({
      courierId: "courier-b",
      getLocationLog: async () => ({ entries: [{ id: 1, status: "failed" }] }),
      storage
    }),
    /LOCATION_LOG_OWNER_MISMATCH/
  );
});

test("sent entries are cleared but pending entries stay queued", async () => {
  const storage = memoryStorage({ "jib-location-log-owner-v1": "courier-a" });
  let cleared = null;
  const result = await syncFailedLocationLog({
    courierId: "courier-a",
    getLocationLog: async () => ({ entries: [
      { id: 1, status: "sent" },
      { id: 2, status: "sent" },
      { id: 3, status: "pending" },
      { id: 4, status: "sent" }
    ] }),
    clearLocationLog: async ({ upToId }) => { cleared = upToId; },
    recordLocation: async () => { throw new Error("must not replay sent entries"); },
    storage
  });
  assert.equal(result.clearedThrough, 2);
  assert.equal(result.blockedBy, "pending");
  assert.equal(cleared, 2);
});

test("a failed point older than one minute is replayed with its original time", async () => {
  const storage = memoryStorage({ "jib-location-log-owner-v1": "courier-a" });
  let sent = null;
  let cleared = null;
  const time = 1796475000000;
  const result = await syncFailedLocationLog({
    courierId: "courier-a",
    now: time + 120_000,
    getLocationLog: async () => ({ entries: [
      { id: 7, status: "failed", time, latitude: 33.9716, longitude: -6.8498, accuracy: 8 }
    ] }),
    clearLocationLog: async ({ upToId }) => { cleared = upToId; },
    recordLocation: async (value) => { sent = value; },
    storage
  });
  assert.equal(result.replayed, 1);
  assert.equal(cleared, 7);
  assert.equal(sent.recordedAt, new Date(time).toISOString());
  assert.equal(sent.eventId, buildCourierLocationEventId({ time, latitude: 33.9716, longitude: -6.8498 }));
});

test("recent failed points are held until they are historical", async () => {
  const storage = memoryStorage({ "jib-location-log-owner-v1": "courier-a" });
  let cleared = false;
  const now = 1796475000000;
  const result = await syncFailedLocationLog({
    courierId: "courier-a",
    now,
    getLocationLog: async () => ({ entries: [
      { id: 8, status: "failed", time: now - 20_000, latitude: 33, longitude: -6 }
    ] }),
    clearLocationLog: async () => { cleared = true; },
    recordLocation: async () => { throw new Error("must wait for the live window"); },
    storage
  });
  assert.equal(result.blockedBy, "recent_failure");
  assert.equal(cleared, false);
});

test("replay errors preserve the failed entry for a later retry", async () => {
  const storage = memoryStorage({ "jib-location-log-owner-v1": "courier-a" });
  let cleared = null;
  const now = 1796475000000;
  const result = await syncFailedLocationLog({
    courierId: "courier-a",
    now,
    getLocationLog: async () => ({ entries: [
      { id: 9, status: "sent" },
      { id: 10, status: "failed", time: now - 120_000, latitude: 33, longitude: -6 }
    ] }),
    clearLocationLog: async ({ upToId }) => { cleared = upToId; },
    recordLocation: async () => { throw new Error("network down"); },
    storage
  });
  assert.equal(result.blockedBy, "sync_error");
  assert.equal(result.errorMessage, "network down");
  assert.equal(cleared, 9);
});
