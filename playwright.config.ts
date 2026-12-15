import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
const isExternalUrl = Boolean(process.env.PLAYWRIGHT_BASE_URL);

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 45_000,
  retries: 0,
  use: {
    baseURL,
    channel: "chrome",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "mobile-360",
      use: {
        ...devices["Pixel 5"],
        channel: "chrome",
        viewport: { width: 360, height: 780 },
      },
    },
    {
      name: "desktop-chrome",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chrome",
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  webServer: isExternalUrl
    ? undefined
    : {
        command: "npm run start",
        url: baseURL,
        reuseExistingServer: false,
        timeout: 60_000,
        env: {
          ALLOW_LOCAL_EPHEMERAL_STORE: "true",
        },
      },
});
