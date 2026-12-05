import test from "node:test";
import assert from "node:assert/strict";
import { branchIsOpenNow, getOpenStoreIds } from "./branch-availability.js";

const approved = {
  status: "approved",
  is_open: true,
  hours_mode: "automatic",
  timezone: "Africa/Casablanca",
  availability_override: "schedule"
};

const saturdayDay = {
  mon: { open: "09:00", close: "18:00", closed: false },
  tue: { open: "09:00", close: "18:00", closed: false },
  wed: { open: "09:00", close: "18:00", closed: false },
  thu: { open: "09:00", close: "18:00", closed: false },
  fri: { open: "09:00", close: "18:00", closed: false },
  sat: { open: "09:00", close: "18:00", closed: false },
  sun: { open: "09:00", close: "18:00", closed: true }
};

test("branch must be administratively enabled and approved before hours are considered", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  assert.equal(branchIsOpenNow({ ...approved, is_open: false, availability_override: "open" }, now), false);
  assert.equal(branchIsOpenNow({ ...approved, status: "pending", availability_override: "open" }, now), false);
});

test("manual availability overrides take precedence over the weekly schedule", () => {
  const now = new Date("2026-12-05T23:00:00Z");
  assert.equal(branchIsOpenNow({ ...approved, availability_override: "open" }, now), true);
  assert.equal(branchIsOpenNow({ ...approved, availability_override: "closed" }, now), false);
});

test("always-open branches remain open throughout the day", () => {
  for (const now of [
    new Date("2026-12-05T00:00:00Z"),
    new Date("2026-12-05T12:00:00Z"),
    new Date("2026-12-05T23:59:00Z")
  ]) {
    assert.equal(branchIsOpenNow({ ...approved, hours_mode: "always_open" }, now), true);
  }
});

test("automatic schedule opens at the start and closes at the exact end", () => {
  const branch = { ...approved, opening_hours: saturdayDay };
  assert.equal(branchIsOpenNow(branch, new Date("2026-12-05T08:00:00Z")), true);
  assert.equal(branchIsOpenNow(branch, new Date("2026-12-05T16:59:00Z")), true);
  assert.equal(branchIsOpenNow(branch, new Date("2026-12-05T17:00:00Z")), false);
});

test("overnight hours remain open after midnight using the previous day's schedule", () => {
  const openingHours = {
    ...saturdayDay,
    sat: { open: "08:00", close: "01:00", closed: false },
    sun: { open: "09:00", close: "18:00", closed: true }
  };
  const branch = { ...approved, opening_hours: openingHours };
  assert.equal(branchIsOpenNow(branch, new Date("2026-12-05T23:30:00Z")), true);
  assert.equal(branchIsOpenNow(branch, new Date("2026-12-05T23:50:00Z")), true);
  assert.equal(branchIsOpenNow(branch, new Date("2026-12-06T00:00:00Z")), false);
});

test("invalid schedules and time zones fail closed", () => {
  assert.equal(branchIsOpenNow({ ...approved, opening_hours: { sat: { open: "25:99", close: "99:99" } } }, new Date("2026-12-05T10:00:00Z")), false);
  assert.equal(branchIsOpenNow({ ...approved, timezone: "Not/A_Time_Zone", hours_mode: "automatic" }, new Date()), false);
});

test("only store IDs with at least one currently open approved branch are returned", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  const branches = [
    { ...approved, store_id: "open-store", opening_hours: saturdayDay },
    { ...approved, store_id: "closed-store", opening_hours: { ...saturdayDay, sat: { open: "20:00", close: "21:00", closed: false } } },
    { ...approved, store_id: "disabled-store", is_open: false, opening_hours: saturdayDay },
    { ...approved, store_id: "same-open-store", opening_hours: saturdayDay }
  ];
  assert.deepEqual([...getOpenStoreIds(branches, now)].sort(), ["open-store", "same-open-store"]);
});

test("3000 deterministic branch availability scenarios match expected open/closed boundaries", () => {
  for (let scenario = 0; scenario < 3000; scenario += 1) {
    const openMinute = 8 * 60 + ((scenario * 17) % (10 * 60));
    const closeMinute = Math.min(23 * 60 + 59, openMinute + 1 + ((scenario * 19) % 360));
    const hhmm = (minutes) => String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    const openingHours = {
      ...saturdayDay,
      sat: { open: hhmm(openMinute), close: hhmm(closeMinute), closed: false }
    };
    const branch = { ...approved, opening_hours: openingHours };
    const localHour = 8 + (scenario % 11);
    const localMinute = (scenario * 23) % 60;
    const now = new Date(Date.UTC(2026, 11, 5, localHour - 1, localMinute));
    const localClock = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Casablanca", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(now);
    const currentMinute = Number(localClock.find(part => part.type === "hour").value) * 60 +
      Number(localClock.find(part => part.type === "minute").value);
    const expected = currentMinute >= openMinute && currentMinute < closeMinute;
    assert.equal(branchIsOpenNow(branch, now), expected, "scenario " + scenario);
  }
});
