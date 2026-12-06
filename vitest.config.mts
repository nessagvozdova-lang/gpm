import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve("src") } },
  test: {
    include: ["qa/unit/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: ["qa/unit/setup.ts"],
    reporters: ["default", "json"],
    outputFile: { json: "qa/evidence/vitest.json" },
  },
});
