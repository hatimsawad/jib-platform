const LOCATION_LOG_OWNER_KEY = "jib-location-log-owner-v1";

function validStorage(storage) {
  if (!storage || typeof storage.getItem !== "function" ||
      typeof storage.setItem !== "function") {
    throw new Error("LOCATION_LOG_OWNER_STORAGE_UNAVAILABLE");
  }
  return storage;
}

export function buildCourierLocationEventId(entry) {
  const time = Number(entry?.time);
  const latitude = Number(entry?.latitude);
  const longitude = Number(entry?.longitude);
  if (!Number.isFinite(time) || time <= 0 ||
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("INVALID_LOCATION_LOG_ENTRY");
  }
  return `${Math.trunc(time)}:${latitude.toFixed(6)}:${longitude.toFixed(6)}`;
}

export async function ensureLocationLogOwner({ courierId, getLocationLog, storage }) {
  if (typeof courierId !== "string" || !courierId.trim() ||
      typeof getLocationLog !== "function") {
    throw new Error("LOCATION_LOG_OWNER_CONFIGURATION_MISSING");
  }
  const safeStorage = validStorage(storage);
  const existingOwner = safeStorage.getItem(LOCATION_LOG_OWNER_KEY);
  const result = await getLocationLog({ limit: 1 });
  const entries = Array.isArray(result?.entries) ? result.entries : [];

  if (entries.length > 0 && existingOwner !== courierId) {
    throw new Error("LOCATION_LOG_OWNER_MISMATCH");
  }
  if (entries.length === 0 && existingOwner !== courierId) {
    safeStorage.setItem(LOCATION_LOG_OWNER_KEY, courierId);
  }
  return true;
}

export async function syncFailedLocationLog({
  courierId,
  getLocationLog,
  clearLocationLog,
  recordLocation,
  storage,
  now = Date.now(),
  limit = 500,
}) {
  if (typeof courierId !== "string" || !courierId.trim() ||
      typeof getLocationLog !== "function" ||
      typeof clearLocationLog !== "function" ||
      typeof recordLocation !== "function") {
    throw new Error("LOCATION_LOG_SYNC_CONFIGURATION_MISSING");
  }

  const safeStorage = validStorage(storage);
  const result = await getLocationLog({ limit });
  const entries = Array.isArray(result?.entries) ? result.entries : [];
  if (entries.length === 0) {
    return { replayed: 0, clearedThrough: null, blockedBy: null };
  }

  const owner = safeStorage.getItem(LOCATION_LOG_OWNER_KEY);
  if (owner !== courierId) {
    throw new Error("LOCATION_LOG_OWNER_MISMATCH");
  }

  let replayed = 0;
  let clearedThrough = null;
  let blockedBy = null;
  let errorMessage = null;

  for (const entry of entries) {
    const id = Number(entry?.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      blockedBy = "invalid_entry";
      break;
    }

    if (entry.status === "sent") {
      clearedThrough = id;
      continue;
    }

    if (entry.status === "failed") {
      const time = Number(entry.time);
      if (!Number.isFinite(time) || time <= 0) {
        blockedBy = "invalid_timestamp";
        break;
      }
      // A recent failed point may still be part of a live trip. Wait until it
      // ages past the live-presence window before replaying it as history.
      if (time > now - 60_000) {
        blockedBy = "recent_failure";
        break;
      }

      try {
        await recordLocation({
          eventId: buildCourierLocationEventId(entry),
          latitude: Number(entry.latitude),
          longitude: Number(entry.longitude),
          accuracy: entry.accuracy == null ? null : Number(entry.accuracy),
          recordedAt: new Date(time).toISOString(),
        });
      } catch (error) {
        blockedBy = "sync_error";
        errorMessage = String(error?.message || error);
        break;
      }
      replayed += 1;
      clearedThrough = id;
      continue;
    }

    blockedBy = entry.status === "pending" ? "pending" : "unknown_status";
    break;
  }

  if (clearedThrough !== null) {
    await clearLocationLog({ upToId: clearedThrough });
  }

  return { replayed, clearedThrough, blockedBy, errorMessage };
}
