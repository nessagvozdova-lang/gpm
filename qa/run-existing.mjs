import { spawnSync } from "node:child_process";
import { applicationEnv } from "./application-env.mjs";
const r = spawnSync(
  process.execPath,
  [
    "--import",
    "tsx",
    "--test",
    "tests/commerce.test.ts",
    "tests/journeys.test.ts",
  ],
  { env: applicationEnv, stdio: "inherit" },
);
process.exit(r.status ?? 1);
