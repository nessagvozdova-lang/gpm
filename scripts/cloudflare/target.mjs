import pg from "pg";
import { Prisma } from "@prisma/client";
import {
  postgresConnectionOptions,
  isSupabasePostgres,
  SUPABASE_CA_CERT,
} from "../../src/lib/postgres-tls.ts";
import { spawn } from "node:child_process";
import { resolve, join } from "node:path";
import { mkdir, chmod, writeFile } from "node:fs/promises";
import { privateJson, digest } from "./common.mjs";

pg.types.setTypeParser(
  1114,
  (value) => new Date(value.replace(" ", "T") + "Z"),
);
export async function targetClient() {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!/^postgres(?:ql)?:\/\//.test(url || ""))
    throw new Error("Set MIGRATION_DATABASE_URL in .env.migration.");
  const client = new pg.Client(postgresConnectionOptions(url));
  await client.connect();
  return client;
}
export async function databaseCliUrl(kind) {
  const original = process.env.MIGRATION_DATABASE_URL;
  const parsed = new URL(original);
  if (!isSupabasePostgres(parsed)) return original;
  const url = new URL(postgresConnectionOptions(original).connectionString);
  await mkdir(".generated", { recursive: true, mode: 0o700 });
  const certificate = resolve(".generated/supabase-ca.crt");
  await writeFile(certificate, SUPABASE_CA_CERT);
  if (kind === "prisma") {
    url.searchParams.set("sslmode", "require");
    url.searchParams.set("sslaccept", "strict");
    url.searchParams.set("sslcert", certificate);
  } else {
    url.searchParams.set("sslmode", "verify-full");
    url.searchParams.set("sslrootcert", certificate);
  }
  return url.toString();
}
export async function backupTarget(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = join(
    resolve(directory),
    "target-" + new Date().toISOString().replaceAll(":", "-") + ".dump",
  );
  const command = process.env.PG_DUMP_BIN || "pg_dump";
  const connection = await databaseCliUrl("libpq");
  const parsed = new URL(connection);
  const dumpEnvironment = {
    ...process.env,
    PGHOST: parsed.hostname,
    PGPORT: parsed.port || "5432",
    PGDATABASE: decodeURIComponent(parsed.pathname.slice(1)),
    PGUSER: decodeURIComponent(parsed.username),
    PGPASSWORD: decodeURIComponent(parsed.password),
    PGSSLMODE: parsed.searchParams.get("sslmode") || "prefer",
    PGSSLROOTCERT: parsed.searchParams.get("sslrootcert") || undefined,
    PGCONNECT_TIMEOUT: "10",
  };
  const names = [
    ...Prisma.dmmf.datamodel.models.map((model) => model.dbName || model.name),
    "_ProductCategories",
    "_prisma_migrations",
    "Session",
    "PasswordReset",
  ];
  const client = await targetClient();
  let tables;
  try {
    const result = await client.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename=ANY($1::text[]) ORDER BY tablename",
      [names],
    );
    tables = result.rows.map((row) => row.tablename);
  } finally {
    await client.end();
  }
  // Keep the backup scoped to this app. Supabase Auth and Storage are managed separately.
  const selection = tables.length
    ? tables.map(
        (name) => '--table=public."' + name.replaceAll('"', '""') + '"',
      )
    : ["--exclude-schema=*"];
  await new Promise((resolve, reject) => {
    const child = spawn(
      command,
      [
        "--format=custom",
        "--no-owner",
        "--no-acl",
        ...selection,
        "--file",
        file,
      ],
      {
        env: dumpEnvironment,
        stdio: ["ignore", "ignore", "pipe"],
      },
    );
    child.stderr.resume();
    child.on("error", () =>
      reject(
        new Error(
          "pg_dump is required for a target backup before applying data.",
        ),
      ),
    );
    child.on("exit", (code) =>
      code
        ? reject(
            new Error(
              "The target database backup failed. No transfer was started.",
            ),
          )
        : resolve(),
    );
  });
  await chmod(file, 0o600);
  await privateJson(file + ".json", {
    createdAt: new Date().toISOString(),
    targetFingerprint: digest(process.env.MIGRATION_DATABASE_URL),
    scope: "gpm-commerce-and-prisma-history",
    tables,
  });
  return file;
}
