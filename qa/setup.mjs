import { mkdir, writeFile, unlink, lstat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { env } from "./environment.mjs";
await mkdir(".qa", { recursive: true });
if (process.argv.includes("--fresh")) {
  let running = false;
  try {
    await fetch("http://127.0.0.1:3100/api/store/config", {
      signal: AbortSignal.timeout(1000),
    });
    running = true;
  } catch {}
  if (running)
    throw new Error(
      "Stop the QA server on 3100 before resetting its synthetic database.",
    );
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    const file = `.qa/store.db${suffix}`;
    try {
      if ((await lstat(file)).isSymbolicLink())
        throw new Error("Refusing a symlinked test database");
      await unlink(file);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}
await writeFile(".qa/store.db", "", { flag: "a" });
for (const args of [
  ["node_modules/prisma/build/index.js", "migrate", "deploy"],
  ["--import", "tsx", "prisma/seed.ts"],
]) {
  const r = spawnSync(process.execPath, args, { env, stdio: "inherit" });
  if (r.status) process.exit(r.status);
}
await writeFile(
  ".qa/ISOLATED_TEST_DATA_ONLY",
  "This directory contains disposable synthetic QA data. Never use prisma/dev.db for these tests.\n",
);
