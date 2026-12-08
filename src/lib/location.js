import { BackgroundGeolocation } from "@capgo/background-geolocation";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { ensureLocationLogOwner } from "./location-log.js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, "");
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
let nativeTrackingActive = false;

function trackingHeaders(accessToken) {
  return {
    Authorization: `Bearer ${accessToken}`,
    apikey: SUPABASE_PUBLISHABLE_KEY,
    "Content-Type": "application/json",
  };
}

export function isNativePlatform() {
  return Capacitor.isNativePlatform();
}

export function hasLocationSupport() {
  return Capacitor.isNativePlatform() ||
    (typeof navigator !== "undefined" && Boolean(navigator.geolocation));
}

export async function requestCourierLocationPermissions() {
  if (!Capacitor.isNativePlatform()) return;

  let status = await BackgroundGeolocation.checkPermissions();
  const missing = [];
  if (status.location !== "granted") missing.push("location");
  if (status.backgroundLocation !== "granted" && status.backgroundLocation !== "always") {
    missing.push("backgroundLocation");
  }
  if (status.notification && status.notification !== "granted") missing.push("notification");

  if (missing.length) {
    status = await BackgroundGeolocation.requestPermissions({ permissions: missing });
  }

  if (status.location !== "granted") throw new Error("LOCATION_PERMISSION_REQUIRED");
  if (status.backgroundLocation !== "granted" && status.backgroundLocation !== "always") {
    await BackgroundGeolocation.openSettings().catch(() => {});
    throw new Error("BACKGROUND_LOCATION_PERMISSION_REQUIRED");
  }
  if (status.notification && status.notification !== "granted") {
    throw new Error("LOCATION_NOTIFICATION_PERMISSION_REQUIRED");
  }
}

export function getCurrentPosition(options = {}) {
  if (Capacitor.isNativePlatform()) return Geolocation.getCurrentPosition(options);
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not available on this device."));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export function watchLocation(onPosition, onError, options = {}) {
  if (Capacitor.isNativePlatform()) {
    let active = true;
    let watchId = null;
    Geolocation.watchPosition(options, (position, pluginError) => {
      if (!active) return;
      if (pluginError) onError?.(pluginError);
      else if (position) onPosition(position);
    }).then((id) => {
      watchId = id;
      if (!active) void Geolocation.clearWatch({ id });
    }).catch((error) => {
      if (active) onError?.(error);
    });
    return () => {
      active = false;
      if (watchId) void Geolocation.clearWatch({ id: watchId });
    };
  }
  if (!navigator.geolocation) {
    onError?.(new Error("Geolocation is not available on this device."));
    return () => {};
  }
  const watchId = navigator.geolocation.watchPosition(onPosition, onError, options);
  return () => navigator.geolocation.clearWatch(watchId);
}

export async function startCourierLocationTracking({ accessToken, courierId, onPosition, onError }) {
  if (!Capacitor.isNativePlatform()) {
    return watchLocation(onPosition, onError, {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 20000,
    });
  }
  if (nativeTrackingActive) return async () => stopCourierLocationTracking();
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !accessToken) {
    throw new Error("LOCATION_AUTH_CONFIGURATION_MISSING");
  }
  await requestCourierLocationPermissions();
  await ensureLocationLogOwner({
    courierId,
    storage: window.localStorage,
    getLocationLog: (options) => BackgroundGeolocation.getLocationLog(options),
  });
  await BackgroundGeolocation.start({
    backgroundTitle: "JIB — تتبع المندوب",
    backgroundMessage: "يحدّث JIB موقعك أثناء ورديتك النشطة فقط. يبدأ التتبع عند بدء العمل ويتوقف عند إيقافه.",
    requestPermissions: false,
    stale: false,
    distanceFilter: 0,
    minIntervalMs: 25000,
    networkFallback: true,
    locationLog: true,
    locationLogSqlite: true,
    locationLogMaxEntries: 350000,
    url: `${SUPABASE_URL}/functions/v1/courier-location`,
    headers: trackingHeaders(accessToken),
  }, (position, error) => {
    if (error) { onError?.(error); return; }
    if (position) onPosition?.({ coords: { latitude: position.latitude, longitude: position.longitude, accuracy: position.accuracy } });
  });
  nativeTrackingActive = true;
  return async () => stopCourierLocationTracking();
}

export async function updateCourierLocationHeaders(accessToken) {
  if (!Capacitor.isNativePlatform() || !nativeTrackingActive || !accessToken) return;
  await BackgroundGeolocation.updateHeaders({ headers: trackingHeaders(accessToken) });
}

export async function stopCourierLocationTracking() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await BackgroundGeolocation.updateHeaders({ headers: {} }).catch(() => {});
    await BackgroundGeolocation.stop();
  } catch {
    // The native service may already have been stopped by Android.
  } finally {
    nativeTrackingActive = false;
  }
}
