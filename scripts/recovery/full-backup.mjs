import { parseEnv } from "node:util";
import {
  readFile,
  writeFile,
  mkdir,
  readdir,
  cp,
  mkdtemp,
  rm,
  copyFile,
  stat,
} from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { createCipheriv, randomBytes, createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { spawn, spawnSync } from "node:child_process";
import { resolve, join, dirname } from "node:path";
import pg from "pg";
import { DatabaseSync } from "node:sqlite";
import { targetClient, databaseCliUrl } from "../cloudflare/target.mjs";
import {
  protectBuffer,
  unprotectBuffer,
  fileManifest,
  sealBackup,
  restoreBackup,
  hashFile,
} from "./archive.mjs";
// Prisma imports local development defaults; explicitly load the approved production backup credentials.
Object.assign(process.env, parseEnv(await readFile(".env.migration", "utf8")));
const { directory: destination } = JSON.parse(
  await readFile(".dev/full-backup-target.json", "utf8"),
);
const key = Buffer.from(
  (await readFile(join(destination, "GPM-recovery-key.txt"), "utf8")).trim(),
  "base64",
);
const authReport = JSON.parse(
  await readFile(join(destination, "auth-report.json"), "utf8"),
);
if (!authReport.encryptedExportVerified)
  throw Error("Verify encrypted Auth before packaging");
const resume = process.env.GPM_BACKUP_RESUME_DIR;
const staging = resume
  ? resolve(resume)
  : await mkdtemp(resolve(".data/recovery-staging-"));
if (!staging.startsWith(resolve(".data/recovery-staging-")))
  throw Error("Unsafe resume directory");
await mkdir(join(staging, "database"), { mode: 0o700, recursive: true });
await mkdir(join(staging, "images"), { mode: 0o700, recursive: true });
const facts = {},
  imageURLs = new Set();
function scan(value) {
  if (typeof value === "string") {
    try {
      const u = new URL(value);
      if (
        u.protocol === "https:" &&
        ["res.cloudinary.com", "images.unsplash.com"].includes(u.hostname)
      )
        imageURLs.add(u.href);
    } catch {}
  } else if (Array.isArray(value)) value.forEach(scan);
  else if (value && typeof value === "object")
    Object.values(value).forEach(scan);
}
function rowHash(rows) {
  return createHash("sha256")
    .update(
      rows
        .map((r) => JSON.stringify(r))
        .sort()
        .join("\n"),
    )
    .digest("hex");
}
let tables;
const databaseCapturedAt = resume
  ? (await stat(join(staging, "database/store.dump.enc"))).birthtime.toISOString()
  : new Date().toISOString();
const dump = join(staging, "database/store.dump.enc");
if (resume) {
  Object.assign(
    facts,
    JSON.parse(
      await readFile(join(staging, "database/table-checksums.json"), "utf8"),
    ),
  );
  tables = Object.keys(facts);
} else {
  const client = await targetClient();
  // Query promises report connection failures; avoid an unhandled idle-client event.
  client.on("error", () => {});
  try {
    await client.query("SET TIME ZONE 'UTC'");
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const snapshot = (
      await client.query("SELECT pg_export_snapshot() AS snapshot")
    ).rows[0].snapshot;
    tables = (
      await client.query(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> 'gpm_profiles' AND has_table_privilege(current_user,format('public.%I',tablename),'SELECT') ORDER BY tablename",
      )
    ).rows.map((r) => r.tablename);
    for (const table of tables) {
      const rows = (
        await client.query(
          'SELECT to_jsonb(t) AS row FROM public."' +
            table.replaceAll('"', '""') +
            '" t',
        )
      ).rows.map((r) => r.row);
      facts[table] = { rows: rows.length, sha256: rowHash(rows) };
      rows.forEach(scan);
    }
    const url = new URL(await databaseCliUrl("libpq"));
    const env = {
      ...process.env,
      PGHOST: url.hostname,
      PGPORT: url.port || "5432",
      PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
      PGUSER: decodeURIComponent(url.username),
      PGPASSWORD: decodeURIComponent(url.password),
      PGSSLMODE: "verify-full",
      PGSSLROOTCERT: url.searchParams.get("sslrootcert"),
      PGCONNECT_TIMEOUT: "15",
    };
    const child = spawn(
      process.env.PG_DUMP_BIN,
      [
        "--format=custom",
        "--no-owner",
        "--no-acl",
        "--snapshot=" + snapshot,
        ...tables.map(
          (t) => '--table=public."' + t.replaceAll('"', '""') + '"',
        ),
      ],
      { env, stdio: ["ignore", "pipe", "pipe"] },
    );
    child.stderr.resume();
    const completion = new Promise((ok, fail) => {
      child.on("error", fail);
      child.on("exit", (code) =>
        code ? fail(Error("Production pg_dump failed")) : ok(),
      );
    });
    const iv = randomBytes(12),
      header = Buffer.concat([Buffer.from("GPMBACKUP1\n"), iv]),
      cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(header);
    await writeFile(dump, header, { mode: 0o600 });
    await Promise.all([
      pipeline(
        child.stdout,
        cipher,
        createWriteStream(dump, { flags: "a", mode: 0o600 }),
      ),
      completion,
    ]);
    const { appendFile } = await import("node:fs/promises");
    await appendFile(dump, cipher.getAuthTag());
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
}
console.log(
  JSON.stringify({
    productionDumpEncrypted: true,
    tables: tables.length,
    rows: Object.values(facts).reduce((n, t) => n + t.rows, 0),
  }),
);
await writeFile(
  join(staging, "database/table-checksums.json"),
  JSON.stringify(facts, null, 2),
);
await copyFile(
  join(destination, "auth-recovery.pgp"),
  join(staging, "database/auth-recovery.pgp"),
);
await copyFile(
  join(destination, "private-config.enc"),
  join(staging, "database/private-config.enc"),
);
await copyFile(
  join(destination, "auth-report.json"),
  join(staging, "database/auth-report.json"),
);
// Restore this exact production dump in an isolated local PostgreSQL, never in the live project.
const temporary = await mkdtemp("/private/tmp/gpm-restore-");
const bin = dirname(process.env.PG_DUMP_BIN),
  data = join(temporary, "db"),
  password = randomBytes(30).toString("base64url"),
  port = 6547;
let started = false,
  local;
const run = (name, args, env = process.env) => {
  const r = spawnSync(join(bin, name), args, {
    env,
    encoding: "utf8",
    maxBuffer: 2e6,
  });
  if (r.status !== 0)
    throw Error(
      "Local recovery check failed: " + name + " " + r.stderr.slice(0, 300),
    );
  return r.stdout;
};
try {
  await writeFile(join(temporary, "pgpass"), password, { mode: 0o600 });
  run("initdb", [
    "-D",
    data,
    "-U",
    "postgres",
    "--auth-local=trust",
    "--auth-host=scram-sha-256",
    "--pwfile=" + join(temporary, "pgpass"),
    "--no-locale",
    "--encoding=UTF8",
    "-L",
    resolve(bin, "../share/postgresql"),
  ]);
  run("pg_ctl", [
    "-D",
    data,
    "-l",
    join(temporary, "server.log"),
    "-o",
    `-p ${port} -h 127.0.0.1 -k ${temporary}`,
    "-w",
    "start",
  ]);
  started = true;
  local = new pg.Client({
    host: "127.0.0.1",
    port,
    user: "postgres",
    password,
    database: "postgres",
  });
  await local.connect();
  await local.query("CREATE DATABASE gpm_recovery");
  await local.end();
  local = undefined;
  await restoreBackup(
    dump,
    join(destination, "GPM-recovery-key.txt"),
    join(temporary, "store.dump"),
  );
  run(
    "pg_restore",
    [
      "--dbname",
      "gpm_recovery",
      "--no-owner",
      "--no-acl",
      "--exit-on-error",
      join(temporary, "store.dump"),
    ],
    {
      ...process.env,
      PGHOST: "127.0.0.1",
      PGPORT: String(port),
      PGUSER: "postgres",
      PGPASSWORD: password,
      PGSSLMODE: "disable",
    },
  );
  local = new pg.Client({
    host: "127.0.0.1",
    port,
    user: "postgres",
    password,
    database: "gpm_recovery",
  });
  await local.connect();
  await local.query("SET TIME ZONE 'UTC'");
  for (const table of tables) {
    const rows = (
      await local.query(
        'SELECT to_jsonb(t) AS row FROM public."' +
          table.replaceAll('"', '""') +
          '" t',
      )
    ).rows.map((r) => r.row);
    if (
      rows.length !== facts[table].rows ||
      rowHash(rows) !== facts[table].sha256
    )
      throw Error("Restored table differs: " + table);
    rows.forEach(scan);
  }
  await writeFile(
    join(staging, "database/restore-check.json"),
    JSON.stringify(
      {
        postgresql: 17,
        tables: tables.length,
        rows: Object.values(facts).reduce((n, t) => n + t.rows, 0),
        allRowsMatch: true,
        productionNotModified: true,
      },
      null,
      2,
    ),
  );
  console.log("Exact production dump restored and all table hashes match.");
} finally {
  if (local) await local.end().catch(() => {});
  if (started) run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  await rm(temporary, { recursive: true, force: true });
}
// Local SQLite is captured logically inside a consistent read transaction and encrypted in memory.
const sqlite = new DatabaseSync("prisma/dev.db", { readOnly: true });
try {
  sqlite.exec("BEGIN");
  const schema = sqlite
    .prepare(
      "SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type,name",
    )
    .all();
  const rows = {};
  for (const t of schema.filter((t) => t.type === "table"))
    rows[t.name] = sqlite
      .prepare('SELECT * FROM "' + t.name.replaceAll('"', '""') + '"')
      .all();
  const raw = JSON.stringify({ schema, tables: rows }, (_, v) =>
    typeof v === "bigint"
      ? { bigint: String(v) }
      : v instanceof Uint8Array
        ? { blob: Buffer.from(v).toString("base64") }
        : v,
  );
  await writeFile(
    join(staging, "database/local-sqlite.json.enc"),
    protectBuffer(Buffer.from(raw), key),
    { mode: 0o600 },
  );
  sqlite.exec("ROLLBACK");
} finally {
  sqlite.close();
}
// Save every current Cloudinary image, including currently unused product/cover images.
const cloud = process.env.CLOUDINARY_CLOUD_NAME,
  resources = [];
let cursor;
do {
  const u = new URL(
    "https://api.cloudinary.com/v1_1/" + cloud + "/resources/image",
  );
  u.searchParams.set("max_results", "500");
  if (cursor) u.searchParams.set("next_cursor", cursor);
  let r;
  for (let attempt = 0; attempt < 3; attempt++) {
    r = await fetch(u, {
    headers: {
      Authorization:
        "Basic " +
        Buffer.from(
          process.env.CLOUDINARY_API_KEY +
            ":" +
            process.env.CLOUDINARY_API_SECRET,
        ).toString("base64"),
    },
    signal: AbortSignal.timeout(30000),
  });
    if (r.ok) break;
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000));
  }
  if (!r.ok) throw Error("Cloudinary inventory failed: " + r.status);
  const j = await r.json();
  resources.push(...j.resources);
  cursor = j.next_cursor;
} while (cursor);
for (const resource of resources) imageURLs.add(resource.secure_url);
await mkdir(join(staging, "images/cloudinary"), { recursive: true });
const imageMap = [];
for (const url of imageURLs) {
  const u = new URL(url);
  if (!["res.cloudinary.com", "images.unsplash.com"].includes(u.hostname))
    throw Error("Unexpected image host");
  const r = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(40000),
  });
  if (!r.ok || !r.headers.get("content-type")?.startsWith("image/"))
    throw Error("Image backup failed: " + r.status);
  const bytes = Buffer.from(await r.arrayBuffer());
  const hash = createHash("sha256").update(bytes).digest("hex");
  const resource = resources.find((v) => v.secure_url === url);
  if (resource?.bytes && resource.bytes !== bytes.length)
    throw Error("Cloudinary original size mismatch");
  const path =
    "images/cloudinary/" +
    hash +
    "." +
    (resource?.format?.match(/^[a-z0-9]{1,8}$/)?.[0] || "bin");
  await writeFile(join(staging, path), bytes, { mode: 0o600 });
  imageMap.push({
    url,
    path,
    sha256: hash,
    bytes: bytes.length,
    publicId: resource?.public_id,
    format: resource?.format,
  });
}
await writeFile(
  join(staging, "images/cloudinary-map.json"),
  JSON.stringify({ cloud, resources, files: imageMap }, null, 2),
);
await cp(".data/product-images", join(staging, "images/local"), {
  recursive: true,
  dereference: true,
});
console.log(
  JSON.stringify({
    cloudinaryAssets: resources.length,
    downloadedImageURLs: imageMap.length,
  }),
);
// Copy source, configuration templates, migrations, static files and the current deployable Worker.
await mkdir(join(staging, "project"), { mode: 0o700 });
const excluded = new Set([
  "node_modules",
  ".next",
  ".data",
  ".dev",
  ".qa",
  ".wrangler",
  ".generated",
  ".git",
  ".env",
  ".env.cloudflare",
  ".env.migration",
  ".dev.vars",
]);
for (const entry of await readdir(".", { withFileTypes: true })) {
  if (excluded.has(entry.name)) continue;
  if (
    (entry.name.startsWith(".env") || entry.name.startsWith(".dev.vars")) &&
    !entry.name.endsWith(".example")
  )
    continue;
  await cp(entry.name, join(staging, "project", entry.name), {
    recursive: true,
    dereference: true,
    filter: (source) => !/\.(?:db|sqlite|sqlite3)(?:-(?:wal|shm|journal))?$/.test(source),
  });
}
for (const name of ["AGENTS.md"])
  await cp(resolve("..", name), join(staging, "workspace-" + name));
// Non-secret infrastructure metadata and public DNS needed to reconstruct routing.
const dns = {};
for (const type of ["A", "AAAA", "NS", "MX", "TXT", "CAA"]) {
  const r = await fetch(
    "https://dns.google/resolve?name=gpmbags.online&type=" + type,
    { signal: AbortSignal.timeout(20000) },
  );
  dns[type] = await r.json();
}
await writeFile(join(staging, "dns.json"), JSON.stringify(dns, null, 2));
await copyFile(".dev/hyperdrive.json", join(staging, "hyperdrive.json"));
await copyFile(
  "scripts/recovery/archive.mjs",
  join(destination, "restore-backup.mjs"),
);
await cp(
  ".dev/recovery-tools/node_modules/openpgp/dist/node",
  join(staging, "tools/openpgp"),
  { recursive: true, dereference: true },
);
await copyFile(
  ".dev/recovery-tools/node_modules/openpgp/LICENSE",
  join(staging, "tools/OpenPGP-LICENSE"),
);
await writeFile(
  join(staging, "RESTORE.md"),
  await readFile("scripts/recovery/RESTORE_TEMPLATE.md"),
);
const manifest = {
  createdAt: new Date().toISOString(),
  databaseCapturedAt,
  authCapturedAt: authReport.capturedAt,
  domain: "https://gpmbags.online",
  worker: "gpm-store",
  databaseTables: tables.length,
  databaseRows: Object.values(facts).reduce((n, t) => n + t.rows, 0),
  cloudinaryAssets: resources.length,
  downloadedImageURLs: imageMap.length,
  authUsers: authReport.counts["auth.users"],
  profiles: authReport.counts["public.gpm_profiles"],
  authRestoreTest:
    "Encrypted export decrypted in memory; live Auth login restoration not tested",
  missingProviderSettings: [
    "Supabase signing/encryption/provider keys and dashboard URL/SMTP settings cannot be exported with the available connector; retain the existing project or reconfigure them",
  ],
  files: await fileManifest(staging),
};
await writeFile(
  join(staging, "manifest.json"),
  JSON.stringify(manifest, null, 2),
);
const archive = join(destination, "GPM-full-backup.enc");
const sealed = await sealBackup(
  staging,
  archive,
  join(destination, "GPM-recovery-key.txt"),
  key,
);
const verifyDir = await mkdtemp(resolve(".qa/recovery-archive-check-"));
const verifiedTar = join(verifyDir, "verified.tar.gz");
const verified = await restoreBackup(
  archive,
  join(destination, "GPM-recovery-key.txt"),
  verifiedTar,
  join(verifyDir, "extracted"),
);
await rm(verifyDir, { recursive: true, force: true });
const summary = {
  createdAt: manifest.createdAt,
  databaseCapturedAt: manifest.databaseCapturedAt,
  authCapturedAt: manifest.authCapturedAt,
  domain: manifest.domain,
  databaseTables: tables.length,
  databaseRows: manifest.databaseRows,
  cloudinaryAssets: resources.length,
  downloadedImageURLs: imageMap.length,
  authUsers: manifest.authUsers,
  profiles: manifest.profiles,
  files: manifest.files.length,
  archive: sealed,
  verification: verified,
  productionRestoreTestPassed: true,
  authLiveRestoreTested: false,
};
await writeFile(
  join(destination, "BACKUP-REPORT.json"),
  JSON.stringify(summary, null, 2),
  { mode: 0o600 },
);
await writeFile(
  join(destination, "SHA256SUMS"),
  sealed.sha256 + "  GPM-full-backup.enc\n",
);
await copyFile(
  "scripts/recovery/RESTORE_TEMPLATE.md",
  join(destination, "RESTORE.md"),
);
await rm(staging, { recursive: true, force: true });
await rm(join(destination, "private-config.enc"));
await rm(join(destination, "auth-recovery.pgp"));
console.log(JSON.stringify({ directory: destination, ...summary }));
