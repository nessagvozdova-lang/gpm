import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./qa/tests",
  testIgnore: "critical.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 12000 },
  retries: 0,
  outputDir: "qa/evidence/test-results",
  reporter: [
    ["list"],
    ["json", { outputFile: "qa/evidence/playwright.json" }],
    ["html", { outputFolder: "qa/evidence/playwright-report", open: "never" }],
  ],
  use: {
    baseURL: process.env.TEST_BASE_URL || "http://127.0.0.1:3100",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: 12000,
  },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        launchOptions: {
          executablePath:
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          args: ["--use-mock-keychain", "--password-store=basic"],
        },
      },
    },
  ],
});
