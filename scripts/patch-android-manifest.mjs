import { readFileSync, writeFileSync } from "node:fs";

const manifestPath = "android/app/src/main/AndroidManifest.xml";
let manifest = readFileSync(manifestPath, "utf8");

const permissions = [
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_BACKGROUND_LOCATION",
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_LOCATION",
  "android.permission.POST_NOTIFICATIONS",
];

for (const permission of permissions) {
  const tag = `<uses-permission android:name="${permission}" />`;
  if (manifest.includes(`android:name="${permission}"`)) continue;
  manifest = manifest.replace("<application", `  ${tag}\n  <application`);
}

writeFileSync(manifestPath, manifest);
console.log("Added JIB courier location and notification permissions.");
