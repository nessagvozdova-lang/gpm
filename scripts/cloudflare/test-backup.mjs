import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseEnv } from "node:util";
import pg from "pg";
import { argumentsFor, readBackup, readJson } from "./common.mjs";
import { bootstrapExistingPublicSchema } from "./bootstrap-postgres.mjs";
import { backupTarget } from "./target.mjs";
import { transferSnapshot, verifySnapshot } from "./transfer.mjs";
const args = argumentsFor();
if (!args.backup) throw new Error("Set --backup to a local snapshot.");
const settings = parseEnv(await readFile(".env.migration", "utf8"));
const bin = dirname(settings.PG_DUMP_BIN || process.env.PG_DUMP_BIN || "");
if (!bin || !resolve(bin).includes(resolve(".dev/tools")))
  throw new Error(
    "Set up local PostgreSQL tools first. This test only uses local tools and new local databases.",
  );
await mkdir(".qa", { recursive: true });
const directory = await mkdtemp(resolve(".qa/backup-restore-"));
const data = join(directory, "db");
const port = Number(args.port || 6546);
let root,
  client,
  restored,
  started = false;
function run(name, values, env = process.env) {
  const result = spawnSync(join(bin, name), values, {
    env,
    encoding: "utf8",
    maxBuffer: 2e6,
  });
  if (result.status !== 0)
    throw new Error(
      "Local test command failed: " + name + " " + result.stderr.slice(0, 600),
    );
  return result.stdout;
}
try {
  run("initdb", [
    "-D",
    data,
    "-U",
    "postgres",
    "--auth=trust",
    "--no-locale",
    "--encoding=UTF8",
    "-L",
    resolve(bin, "../share/postgresql"),
  ]);
  run("pg_ctl", [
    "-D",
    data,
    "-l",
    join(directory, "server.log"),
    "-o",
    `-p ${port} -h 127.0.0.1 -k ${directory}`,
    "-w",
    "start",
  ]);
  started = true;
  root = new pg.Client({
    host: "127.0.0.1",
    port,
    user: "postgres",
    database: "postgres",
  });
  await root.connect();
  await root.query(
    "CREATE ROLE app_qa LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS NOINHERIT",
  );
  await root.query("CREATE DATABASE backup_test");
  await root.query("CREATE DATABASE backup_restore");
  await root.end();
  root = undefined;
  for (const database of ["backup_test", "backup_restore"]) {
    const owner = new pg.Client({
      host: "127.0.0.1",
      port,
      user: "postgres",
      database,
    });
    await owner.connect();
    await owner.query("GRANT USAGE,CREATE ON SCHEMA public TO app_qa");
    if (database === "backup_test") {
      await owner.query(
        "CREATE TABLE public.gpm_profiles(id text primary key); INSERT INTO public.gpm_profiles VALUES ('protected-profile'); REVOKE ALL ON public.gpm_profiles FROM PUBLIC",
      );
    }
    await owner.end();
  }
  const url = `postgresql://app_qa@127.0.0.1:${port}/backup_test`;
  process.env.MIGRATION_DATABASE_URL = url;
  process.env.PG_DUMP_BIN = settings.PG_DUMP_BIN;
  await backupTarget(directory);
  await bootstrapExistingPublicSchema();
  const migration = spawnSync(
    process.execPath,
    [
      "node_modules/prisma/build/index.js",
      "migrate",
      "deploy",
      "--schema",
      "prisma/postgresql/schema.prisma",
    ],
    { env: { ...process.env, DATABASE_URL: url }, encoding: "utf8" },
  );
  assert.equal(
    migration.status,
    0,
    "Local PostgreSQL migrations must pass: " +
      migration.stdout +
      " " +
      migration.stderr,
  );
  const snapshot = await readBackup(resolve(args.backup));
  const map = await readJson(resolve(args.backup, "cloudinary-map.json"));
  client = new pg.Client({ connectionString: url });
  await client.connect();
  await transferSnapshot(client, snapshot, map, { apply: true });
  await assert.rejects(
    () => client.query("SELECT * FROM public.gpm_profiles"),
    /permission denied/,
  );
  process.env.MIGRATION_DATABASE_URL = url;
  process.env.PG_DUMP_BIN = settings.PG_DUMP_BIN;
  const dump = await backupTarget(directory);
  const manifest = await readJson(dump + ".json");
  assert.ok(!manifest.tables.includes("gpm_profiles"));
  assert.equal(manifest.tables.length, 22);
  run(
    "pg_restore",
    ["--dbname", "backup_restore", "--no-owner", "--no-acl", dump],
    {
      ...process.env,
      PGHOST: "127.0.0.1",
      PGPORT: String(port),
      PGUSER: "app_qa",
      PGDATABASE: "backup_restore",
    },
  );
  restored = new pg.Client({
    host: "127.0.0.1",
    port,
    user: "app_qa",
    database: "backup_restore",
  });
  await restored.connect();
  await verifySnapshot(restored, snapshot, map);
  assert.equal(
    (await restored.query("SELECT to_regclass('public.gpm_profiles') AS name"))
      .rows[0].name,
    null,
  );
  const report = {
    postgresql: "17",
    migrations: "passed",
    backup: "passed",
    restore: "passed",
    verifiedRows: snapshot.tables.reduce((n, t) => n + t.rows.length, 0),
    dumpedTables: manifest.tables.length,
    protectedAuthProfileExcluded: true,
  };
  await writeFile(
    ".qa/cloudflare-backup-report.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report));
} finally {
  for (const c of [root, client, restored])
    if (c) await c.end().catch(() => {});
  if (started) run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  await rm(directory, { recursive: true, force: true });
}
