export const WEEK_DAYS = Object.freeze([
  ["mon", "الإثنين"], ["tue", "الثلاثاء"], ["wed", "الأربعاء"],
  ["thu", "الخميس"], ["fri", "الجمعة"], ["sat", "السبت"], ["sun", "الأحد"]
]);

function getLocalClock(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timeZone || "Africa/Casablanca",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function minutesFromTime(value) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function isWithinSlot(slot, atMinutes, previousDay = false) {
  if (!slot || slot.closed) return false;
  const start = minutesFromTime(slot.open);
  const end = minutesFromTime(slot.close);
  if (start === null || end === null || start === end) return false;
  if (previousDay) return start > end && atMinutes < end;
  return start < end ? atMinutes >= start && atMinutes < end : atMinutes >= start;
}

export function branchIsOpenNow(branch, now = new Date()) {
  if (!branch?.is_open || branch.status !== "approved") return false;
  if (branch.availability_override === "open") return true;
  if (branch.availability_override === "closed") return false;
  if (branch.hours_mode === "always_open") return true;

  let local;
  try {
    local = getLocalClock(now, branch.timezone || "Africa/Casablanca");
  } catch {
    return false;
  }

  const dayNames = {
    Mon: "mon", Tue: "tue", Wed: "wed", Thu: "thu",
    Fri: "fri", Sat: "sat", Sun: "sun"
  };
  const day = dayNames[local.weekday];
  if (!day) return false;

  const index = WEEK_DAYS.findIndex(([key]) => key === day);
  const previousDay = WEEK_DAYS[(index + WEEK_DAYS.length - 1) % WEEK_DAYS.length][0];
  const minutes = Number(local.hour) * 60 + Number(local.minute);
  const currentSlot = branch.opening_hours?.[day];
  const previousSlot = branch.opening_hours?.[previousDay];

  return isWithinSlot(currentSlot, minutes) || isWithinSlot(previousSlot, minutes, true);
}

export function getOpenStoreIds(branches = [], now = new Date()) {
  const storeIds = new Set();
  for (const branch of branches) {
    if (branchIsOpenNow(branch, now) && typeof branch.store_id === "string" && branch.store_id) {
      storeIds.add(branch.store_id);
    }
  }
  return storeIds;
}
