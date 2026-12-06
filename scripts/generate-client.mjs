import { loadEnvFile } from "node:process";
import { spawnSync } from "node:child_process";
try {
  loadEnvFile(".env");
} catch {}
const schema = process.env.DATABASE_URL?.startsWith("postgres")
  ? "prisma/postgresql/schema.prisma"
  : "prisma/schema.prisma";
const result = spawnSync(
  process.execPath,
  ["node_modules/prisma/build/index.js", "generate", "--schema", schema],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
