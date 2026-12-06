import { Prisma } from "@prisma/client";
import { readFile, readdir } from "node:fs/promises";
import { runPrismaCommand } from "./prisma-command.mjs";
import { targetClient } from "./target.mjs";

// Supabase already has identity tables in public. Create the exact first commerce
// migration before baselining it, so Prisma never mistakes these tables for GPM.
export async function bootstrapExistingPublicSchema() {
  const client = await targetClient();
  let initial;
  try {
    const names = Prisma.dmmf.datamodel.models
      .map((model) => model.dbName || model.name)
      .concat("_ProductCategories");
    const { rows } = await client.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public'",
    );
    let history = 0;
    if (rows.some((row) => row.tablename === "_prisma_migrations"))
      history = Number(
        (
          await client.query(
            'SELECT count(*) AS count FROM public."_prisma_migrations"',
          )
        ).rows[0].count,
      );
    if (history) return false;
    if (rows.some((row) => names.includes(row.tablename)))
      throw new Error(
        "Commerce tables already exist without migration history. Audit the schema before baselining.",
      );
    if (
      !(
        await client.query(
          "SELECT to_regnamespace('public') IS NOT NULL AS exists",
        )
      ).rows[0].exists
    )
      return false;
    const migrations = (
      await readdir("prisma/postgresql/migrations", { withFileTypes: true })
    )
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    initial = migrations[0];
    const original = await readFile(
      `prisma/postgresql/migrations/${initial}/migration.sql`,
      "utf8",
    );
    // public already exists. Omitting this no-op avoids requiring database CREATE.
    const sql = original.replace(
      'CREATE SCHEMA IF NOT EXISTS "public";',
      "-- Existing public schema retained.",
    );
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    await client.end();
  }
  const code = await runPrismaCommand([
    "migrate",
    "resolve",
    "--applied",
    initial,
    "--schema",
    "prisma/postgresql/schema.prisma",
  ]);
  if (code !== 0)
    throw new Error(
      "Initial commerce migration was created but migration history could not be recorded. Audit before retrying.",
    );
  return true;
}
