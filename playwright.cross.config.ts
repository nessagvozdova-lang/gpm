import config from "./playwright.config";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  ...config,
  testIgnore: [],
  testMatch: "critical.spec.ts",
  outputDir: "qa/evidence/cross-results",
  reporter: [
    ["list"],
    ["json", { outputFile: "qa/evidence/cross-browser.json" }],
  ],
  projects: [
    config.projects![0],
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
});
