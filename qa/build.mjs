import { spawnSync } from "node:child_process";
import { applicationEnv } from "./application-env.mjs";
const r = spawnSync(
  process.execPath,
  ["node_modules/next/dist/bin/next", "build"],
  {
    env: {
      ...applicationEnv,
      NODE_ENV: "production",
      NEXT_DIST_DIR: ".qa/production",
    },
    stdio: "inherit",
  },
);
process.exit(r.status ?? 1);
