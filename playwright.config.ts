import "dotenv/config"

import { defineConfig } from "@playwright/test"

const BASE_URL = process.env.QA_BASE_URL || "http://localhost:3000"
const headed = process.env.QA_HEADLESS !== "1"

export default defineConfig({
  testDir: "./tests",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "tests/reports/html", open: "never" }],
    ["json", { outputFile: "tests/reports/results.json" }],
  ],
  use: {
    baseURL: BASE_URL,
    headless: !headed,
    viewport: { width: 1440, height: 1000 },
    launchOptions: headed ? { args: ["--start-maximized"] } : {},
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    storageState: "tests/.auth/reviewer.json",
  },
  globalSetup: "./tests/global-setup.ts",
  projects: [{ name: "chromium" }],
})
