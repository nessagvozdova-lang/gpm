import { readFile, writeFile, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
await mkdir(".generated", { recursive: true });
let schema = await readFile("prisma/postgresql/schema.prisma", "utf8");
schema = schema.replace(
  'provider = "prisma-client-js"',
  'provider = "prisma-client-js"\n output = "../node_modules/@gpm/prisma-cloudflare"\n engineType = "client"',
);
await writeFile(".generated/cloudflare.prisma", schema);
const result = spawnSync(
  process.execPath,
  [
    "node_modules/prisma/build/index.js",
    "generate",
    "--schema",
    resolve(".generated/cloudflare.prisma"),
  ],
  {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: "postgresql://localhost/gpm_build" },
  },
);
process.exit(result.status ?? 1);
