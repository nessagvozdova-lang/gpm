import { loadEnvFile } from "node:process";
import { spawnSync } from "node:child_process";
import { argumentsFor, readJson, requireWriteApproval } from "./common.mjs";
const args = argumentsFor();
requireWriteApproval(args);
loadEnvFile(".env.cloudflare");
const built = await readJson(".open-next/gpm-build.json");
for (const [name, key] of [
  ["APP_URL", "appURL"],
  ["NEXT_PUBLIC_SUPABASE_URL", "supabaseURL"],
  ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "supabaseKey"],
]) {
  if (!process.env[name] || process.env[name] !== built[key])
    throw new Error("Build settings changed. Run pnpm cf:build again.");
}
if (
  !built.appURL.startsWith("https://") ||
  !built.supabaseURL.startsWith("https://") ||
  /localhost|127\.0\.0\.1|example\.|YOUR[-_]/i.test(
    built.appURL + " " + built.supabaseURL,
  ) ||
  built.supabaseKey.startsWith("qa-")
)
  throw new Error(
    "Local test builds cannot be published. Set real public settings in .env.cloudflare and rebuild.",
  );
const result = spawnSync(
  process.execPath,
  [
    "node_modules/@opennextjs/cloudflare/dist/cli/index.js",
    "deploy",
    "--env",
    args.environment,
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      // OpenNext inspects bindings through a local platform proxy before upload.
      // It does not query this database; the deployed binding uses Hyperdrive's origin.
      CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE:
        process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ||
        "postgresql://localhost:1/gpm_deploy_placeholder",
    },
  },
);
process.exit(result.status ?? 1);
