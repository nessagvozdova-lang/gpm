import { spawnSync } from "node:child_process";
import { loadEnvFile } from "node:process";
import { privateJson } from "./common.mjs";
try {
  loadEnvFile(".env.cloudflare");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
for (const name of [
  "APP_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
]) {
  if (!process.env[name] || /YOUR[-_]/i.test(process.env[name]))
    throw new Error("Set " + name + " in .env.cloudflare before building.");
}
for (const name of ["APP_URL", "NEXT_PUBLIC_SUPABASE_URL"]) {
  const url = new URL(process.env[name]);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["", "/"].includes(url.pathname)
  )
    throw new Error(name + " must be an origin URL.");
}
const env = {
  ...process.env,
  GPM_DEPLOY_TARGET: "cloudflare",
  NEXT_DIST_DIR: ".next",
  DATABASE_URL: "postgresql://localhost/gpm_build",
};
for (const name of [
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "RESEND_API_KEY",
  "OPENAI_API_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "MIGRATION_DATABASE_URL",
  "CLOUDFLARE_API_TOKEN",
])
  env[name] = "";
const result = spawnSync(
  process.execPath,
  ["node_modules/@opennextjs/cloudflare/dist/cli/index.js", "build"],
  { stdio: "inherit", env },
);
if (result.status === 0) {
  await privateJson(".open-next/gpm-build.json", {
    createdAt: new Date().toISOString(),
    appURL: env.APP_URL,
    supabaseURL: env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}
process.exit(result.status ?? 1);
