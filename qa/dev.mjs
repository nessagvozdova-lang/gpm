import { spawn } from "node:child_process";
import { env, appPort, servicePort } from "./environment.mjs";
import { applicationEnv } from "./application-env.mjs";
import { startServices } from "./services.mjs";
await startServices({ port: servicePort, appURL: env.APP_URL });
const production = process.argv.includes("--production");
const fixture = spawn(process.execPath, ["--import", "tsx", "qa/fixtures.ts"], {
  env: applicationEnv,
  stdio: "inherit",
});
await new Promise((resolve, reject) =>
  fixture.on("exit", (code) =>
    code ? reject(new Error("Fixtures failed")) : resolve(),
  ),
);
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    production ? "start" : "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(appPort),
  ],
  {
    env: {
      ...applicationEnv,
      ...(production
        ? { NODE_ENV: "production", NEXT_DIST_DIR: ".qa/production" }
        : {}),
    },
    stdio: "inherit",
  },
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    child.kill(signal);
    process.exit(0);
  });
child.on("exit", (code) => process.exit(code || 0));
