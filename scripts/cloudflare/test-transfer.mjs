import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";
import { argumentsFor, readBackup } from "./common.mjs";
import { transferSnapshot, verifySnapshot } from "./transfer.mjs";
import "./target.mjs";
const args = argumentsFor();
if (!args.backup)
  throw new Error(
    "Set --backup to a local backup. Tests write only to a new local PostgreSQL cluster.",
  );
const snapshot = await readBackup(resolve(args.backup));
await mkdir(".qa", { recursive: true });
const directory = await mkdtemp(resolve(".qa/cloudflare-postgres-"));
const port = Number(args.port || 6544);
const cluster = new EmbeddedPostgres({
  databaseDir: join(directory, "db"),
  port,
  user: "postgres",
  password: "gpm-local-test-only",
  persistent: false,
  autoRehydrateSymlinks: true,
  onLog() {},
  onError() {},
});
let client;
try {
  await cluster.initialise();
  await cluster.start();
  await cluster.createDatabase("gpm_test");
  const url = `postgresql://postgres:gpm-local-test-only@127.0.0.1:${port}/gpm_test`;
  const migrated = spawnSync(
    process.execPath,
    [
      "node_modules/prisma/build/index.js",
      "migrate",
      "deploy",
      "--schema",
      "prisma/postgresql/schema.prisma",
    ],
    { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } },
  );
  assert.equal(migrated.status, 0, "PostgreSQL migrations must succeed");
  client = cluster.getPgClient("gpm_test");
  await client.connect();
  const photoMap = Object.fromEntries(
    Object.entries(snapshot.photos).map(([url, image]) => [
      url,
      {
        sha256: image.sha256,
        url: `https://res.cloudinary.com/qa/image/upload/gpm-migrated/${image.sha256}.webp`,
      },
    ]),
  );
  const plan = await transferSnapshot(client, snapshot, photoMap);
  assert.equal(
    (await client.query('SELECT count(*)::int AS count FROM "Product"')).rows[0]
      .count,
    0,
  );
  await transferSnapshot(client, snapshot, photoMap, { apply: true });
  const repeat = await transferSnapshot(client, snapshot, photoMap, {
    apply: true,
  });
  assert.ok(repeat.every((table) => table.inserted === 0));
  await verifySnapshot(client, snapshot, photoMap);
  const category = snapshot.tables.find((table) => table.name === "Category")
    .rows[0];
  if (category) {
    await client.query('UPDATE "Category" SET name=$1 WHERE id=$2', [
      "Intentional test conflict",
      category.id,
    ]);
    const rollbackUser = {
      id: "gpm-local-rollback-check",
      email: "rollback-only@example.test",
      name: "Rollback check",
      supabaseId: null,
      role: "CUSTOMER",
      createdAt: new Date().toISOString(),
    };
    const conflicting = {
      ...snapshot,
      tables: snapshot.tables.map((table) =>
        table.name === "User"
          ? { ...table, rows: [...table.rows, rollbackUser] }
          : table,
      ),
    };
    await assert.rejects(
      () => transferSnapshot(client, conflicting, photoMap, { apply: true }),
      /differs/,
    );
    assert.equal(
      (
        await client.query(
          'SELECT count(*)::int AS count FROM "User" WHERE id=$1',
          [rollbackUser.id],
        )
      ).rows[0].count,
      0,
    );
    await client.query('UPDATE "Category" SET name=$1 WHERE id=$2', [
      category.name,
      category.id,
    ]);
  }
  await verifySnapshot(client, snapshot, photoMap);
  const report = {
    migrations: "passed",
    dryRun: "no writes",
    transfer: "passed",
    repeat: "no duplicates",
    conflict: "stopped safely",
    tables: plan.length,
    rows: plan.reduce((n, table) => n + table.wouldInsert, 0),
    photos: Object.keys(photoMap).length,
  };
  await writeFile(
    ".qa/cloudflare-transfer-report.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
  if (args.hold) {
    await writeFile(
      ".qa/cloudflare-worker.env",
      `DATABASE_URL=${url}\nAPP_URL=http://localhost:8787\nNEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3911\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=qa-publishable-key\nALLOW_COD=true\nCLOUDINARY_CLOUD_NAME=qa\nCLOUDINARY_API_KEY=qa-public\nCLOUDINARY_API_SECRET=qa-private\nCLOUDINARY_API_BASE_URL=http://127.0.0.1:3911\nRESEND_API_KEY=re_qa_local_only\nRESEND_API_BASE_URL=http://127.0.0.1:3911\nEMAIL_FROM=GPM QA <qa@example.test>\n`,
    );
    console.log(
      "Local PostgreSQL is ready for Workers preview. Stop this process after testing.",
    );
    await new Promise((done) => {
      process.once("SIGTERM", done);
      process.once("SIGINT", done);
    });
  }
} finally {
  if (client) await client.end();
  await cluster.stop();
  await rm(directory, { recursive: true, force: true });
}
