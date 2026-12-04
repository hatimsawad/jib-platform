import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";

export function hasLocationSupport() {
  return Capacitor.isNativePlatform() ||
    (typeof navigator !== "undefined" && Boolean(navigator.geolocation));
}

export function getCurrentPosition(options = {}) {
  if (Capacitor.isNativePlatform()) {
    return Geolocation.getCurrentPosition(options);
  }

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
