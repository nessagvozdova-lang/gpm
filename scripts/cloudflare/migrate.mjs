import { bootstrapExistingPublicSchema } from "./bootstrap-postgres.mjs";
import { runPrismaCommand } from "./prisma-command.mjs";
import {
  argumentsFor,
  loadMigrationEnv,
  requireWriteApproval,
} from "./common.mjs";
import { backupTarget } from "./target.mjs";
const args = argumentsFor();
loadMigrationEnv();
if (!/^postgres(?:ql)?:\/\//.test(process.env.MIGRATION_DATABASE_URL || ""))
  throw new Error("Set MIGRATION_DATABASE_URL in .env.migration.");
if (args.apply) {
  requireWriteApproval(args);
  const file = await backupTarget(".data/postgresql-backups");
  console.log("Target backup saved to " + file);
  await bootstrapExistingPublicSchema();
}
const code = await runPrismaCommand([
  "migrate",
  args.apply ? "deploy" : "status",
  "--schema",
  "prisma/postgresql/schema.prisma",
]);
process.exit(code);
