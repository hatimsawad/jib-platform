import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    serviceWorkers: "block",
    screenshot: "on",
    video: "on",
    trace: "retain-on-failure"
  },
  projects: [
    {
      name: "mobile-390x844",
      use: { viewport: { width: 390, height: 844 } }
    },
    {
      name: "desktop-1440x900",
      use: { viewport: { width: 1440, height: 900 } }
    }
  ],
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 30000
  }
});
