import { spawn } from "node:child_process";
import { mkdir, open, writeFile } from "node:fs/promises";
import { applicationEnv } from "./application-env.mjs";
const stages = [];
async function run(name, args) {
  const file = `qa/evidence/logs/${name}.log`,
    out = await open(file, "w"),
    started = Date.now();
  console.log(`Starting ${name}`);
  const child = spawn(process.execPath, args, {
    env: applicationEnv,
    stdio: ["ignore", out.fd, out.fd],
  });
  const code = await new Promise((resolve) => child.on("exit", resolve));
  await out.close();
  const stage = {
    name,
    command: `node ${args.join(" ")}`,
    code,
    durationMs: Date.now() - started,
    log: file,
  };
  stages.push(stage);
  await writeFile(
    "qa/evidence/execution.json",
    JSON.stringify(stages, null, 2),
  );
  console.log(
    `${name}: ${code === 0 ? "PASS" : "FAIL"} (${stage.durationMs}ms)`,
  );
  return code;
}
await mkdir("qa/evidence/logs", { recursive: true });
await run("typecheck", ["node_modules/typescript/bin/tsc", "--noEmit"]);
await run("eslint", [
  "node_modules/eslint/bin/eslint.js",
  "src",
  "--format",
  "json",
  "--output-file",
  "qa/evidence/eslint.json",
]);
await run("unit", ["node_modules/vitest/vitest.mjs", "run"]);
await run("existing", ["qa/run-existing.mjs"]);
await run("e2e", ["node_modules/@playwright/test/cli.js", "test"]);
await run("cross-browser", [
  "node_modules/@playwright/test/cli.js",
  "test",
  "--config",
  "playwright.cross.config.ts",
]);
await run("performance", ["qa/performance.mjs"]);
process.exit(stages.some((s) => s.code !== 0) ? 1 : 0);
