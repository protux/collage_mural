import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;

/**
 * Browsers (ADR 0012): Chromium, Firefox and a phone everywhere. WebKit (Safari engine)
 * needs system libraries that are only guaranteed on the CI's Ubuntu image, so it runs
 * there (or locally with PW_WEBKIT=1).
 */
const webkit = CI || !!process.env.PW_WEBKIT;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    locale: "de-DE",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
    ...(webkit
      ? [
          { name: "webkit", use: { ...devices["Desktop Safari"] } },
          { name: "mobile-safari", use: { ...devices["iPhone 14"] } },
        ]
      : []),
  ],
  webServer: {
    command: "npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !CI,
  },
});
