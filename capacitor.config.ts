import type { CapacitorConfig } from "@capacitor/cli";

const apps = {
  customer: { appId: "ma.jib.customer", appName: "JIB — جيب" },
  merchant: { appId: "ma.jib.merchant", appName: "JIB Merchant" },
  courier: { appId: "ma.jib.courier", appName: "JIB Livreur" },
  manager: { appId: "ma.jib.manager", appName: "JIB Manager" },
} as const;

const requestedWorkspace = process.env.JIB_APP_WORKSPACE ?? "customer";
const selectedApp = apps[requestedWorkspace as keyof typeof apps] ?? apps.customer;

const config: CapacitorConfig = {
  appId: selectedApp.appId,
  appName: selectedApp.appName,
  webDir: "dist",
  server: { androidScheme: "https" },
  android: { useLegacyBridge: true },
  plugins: {
    BackgroundGeolocation: { locationLogSqlite: true },
  },
};

export default config;
