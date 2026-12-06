import { PrismaClient, Prisma } from "@prisma/client";
import { mkdir, copyFile, readFile, chmod } from "node:fs/promises";
import { resolve, basename, join, dirname } from "node:path";
import { argumentsFor, privateJson, digest, localPhotos } from "./common.mjs";

export async function backupLocal({
  source = resolve("prisma/dev.db"),
  output = resolve(
    ".data/deploy-backups",
    new Date().toISOString().replaceAll(":", "-"),
  ),
  images = resolve(".data/product-images"),
} = {}) {
  await mkdir(dirname(output), { recursive: true, mode: 0o700 });
  await mkdir(output, { recursive: false, mode: 0o700 });
  const sqlite = join(output, "store.db");
  const live = new PrismaClient({
    datasources: { db: { url: "file:" + resolve(source) } },
  });
  try {
    await live.$executeRawUnsafe(
      "VACUUM INTO '" + sqlite.replaceAll("'", "''") + "'",
    );
  } finally {
    await live.$disconnect();
  }
  await chmod(sqlite, 0o600);
  const client = new PrismaClient({
    datasources: { db: { url: "file:" + sqlite } },
  });
  try {
    const models = Prisma.dmmf.datamodel.models;
    const pending = [...models];
    const ordered = [];
    while (pending.length) {
      const index = pending.findIndex((model) =>
        model.fields
          .filter((field) => field.relationFromFields?.length)
          .every((field) => ordered.some((done) => done.name === field.type)),
      );
      if (index < 0)
        throw new Error("The schema has a cyclic foreign-key dependency.");
      ordered.push(...pending.splice(index, 1));
    }
    const tables = [];
    for (const model of ordered) {
      const columns = model.fields
        .filter((field) => field.kind !== "object")
        .map((field) => ({
          name: field.name,
          type: field.type,
          required: field.isRequired,
        }));
      const keys =
        model.primaryKey?.fields ||
        model.fields.filter((field) => field.isId).map((field) => field.name);
      if (!keys.length)
        throw new Error("Missing primary key for " + model.name);
      const rows = await client[
        model.name[0].toLowerCase() + model.name.slice(1)
      ].findMany({
        select: Object.fromEntries(columns.map((field) => [field.name, true])),
        orderBy: keys.map((key) => ({ [key]: "asc" })),
      });
      tables.push({
        name: model.dbName || model.name,
        keys,
        columns,
        rows,
      });
    }
    tables.push({
      name: "_ProductCategories",
      keys: ["A", "B"],
      columns: [
        { name: "A", type: "String" },
        { name: "B", type: "String" },
      ],
      rows: await client.$queryRawUnsafe(
        'SELECT "A", "B" FROM "_ProductCategories" ORDER BY "A", "B"',
      ),
    });
    const normalized = JSON.parse(JSON.stringify(tables));
    await mkdir(join(output, "photos"), { mode: 0o700 });
    const photos = {};
    for (const url of localPhotos(normalized)) {
      const file = basename(url);
      const bytes = await readFile(join(images, file));
      if (digest(bytes) + ".webp" !== file)
        throw new Error("A photo's content differs from its filename: " + file);
      await copyFile(join(images, file), join(output, "photos", file));
      photos[url] = { file, sha256: digest(bytes) };
    }
    const snapshot = {
      version: 1,
      createdAt: new Date().toISOString(),
      schemaHash: digest(await readFile("prisma/postgresql/schema.prisma")),
      tables: normalized,
      photos,
    };
    await privateJson(join(output, "snapshot.json"), snapshot);
    await privateJson(join(output, "backup.json"), {
      createdAt: snapshot.createdAt,
      sqliteHash: digest(await readFile(sqlite)),
      snapshotHash: digest(await readFile(join(output, "snapshot.json"))),
      tables: tables.map((table) => ({
        name: table.name,
        rows: table.rows.length,
      })),
      photos: Object.keys(photos).length,
    });
    return output;
  } finally {
    await client.$disconnect();
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(import.meta.filename)
) {
  const args = argumentsFor();
  const output = await backupLocal({
    source: args.source,
    output: args.output,
    images: args.images,
  });
  console.log("Backup saved to " + output);
}
