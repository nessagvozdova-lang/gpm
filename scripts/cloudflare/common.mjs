import { createHash } from "node:crypto";
import { loadEnvFile } from "node:process";
import { mkdir, writeFile, rename, readFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";

export function argumentsFor(argv = process.argv.slice(2)) {
  const result = {};
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i];
    if (!name.startsWith("--")) throw new Error("Use named --options.");
    result[name.slice(2)] =
      argv[i + 1]?.startsWith("--") || !argv[i + 1] ? true : argv[++i];
  }
  return result;
}
export function loadMigrationEnv() {
  try {
    loadEnvFile(".env.migration");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
export function requireWriteApproval(args) {
  if (!["staging", "production"].includes(args.environment))
    throw new Error("Set --environment staging or --environment production.");
  if (args.environment === "production" && !args["confirm-production"])
    throw new Error(
      "Production writes require --confirm-production after the owner's approval.",
    );
}
export async function privateJson(file, value) {
  await mkdir(dirname(resolve(file)), { recursive: true, mode: 0o700 });
  const temporary = resolve(file) + ".tmp-" + process.pid;
  await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", {
    mode: 0o600,
  });
  await rename(temporary, resolve(file));
}
export async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}
export function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
export const photoPattern = /\/images\/catalog\/[a-f0-9]{64}\.webp/g;
export function localPhotos(value, urls = new Set()) {
  if (typeof value === "string")
    for (const url of value.match(photoPattern) ?? []) urls.add(url);
  else if (Array.isArray(value))
    for (const item of value) localPhotos(item, urls);
  else if (value && typeof value === "object")
    for (const item of Object.values(value)) localPhotos(item, urls);
  return urls;
}
export function replacePhotos(value, photoMap) {
  if (typeof value === "string")
    return value.replace(photoPattern, (url) => {
      if (!photoMap[url])
        throw new Error(
          "A referenced photograph has not been transferred: " + url,
        );
      return photoMap[url].url;
    });
  if (Array.isArray(value))
    return value.map((item) => replacePhotos(item, photoMap));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        replacePhotos(item, photoMap),
      ]),
    );
  return value;
}
export function canonical(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  return value;
}
export function same(a, b) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}
export function identifier(name) {
  return '"' + name.replaceAll('"', '""') + '"';
}

export async function readBackup(directory) {
  const metadata = await readJson(resolve(directory, "backup.json"));
  const bytes = await readFile(resolve(directory, "snapshot.json"));
  if (digest(bytes) !== metadata.snapshotHash)
    throw new Error("Snapshot checksum mismatch.");
  if (
    digest(await readFile(resolve(directory, "store.db"))) !==
    metadata.sqliteHash
  )
    throw new Error("SQLite backup checksum mismatch.");
  const snapshot = JSON.parse(bytes.toString());
  if (
    snapshot.version !== 1 ||
    snapshot.schemaHash !==
      digest(await readFile("prisma/postgresql/schema.prisma"))
  )
    throw new Error("Backup schema differs from this project.");
  return snapshot;
}

export function validatePhotoMap(snapshot, map) {
  for (const [url, photo] of Object.entries(snapshot.photos)) {
    const entry = map[url];
    if (!entry || entry.sha256 !== photo.sha256)
      throw new Error(
        "An image mapping is missing or has a different checksum.",
      );
    const remote = new URL(entry.url);
    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    if (
      remote.protocol !== "https:" ||
      remote.hostname !== "res.cloudinary.com" ||
      (cloud && !remote.pathname.startsWith("/" + cloud + "/image/upload/")) ||
      !remote.pathname.includes("/gpm-migrated/" + photo.sha256)
    )
      throw new Error(
        "An image mapping points to an unexpected Cloudinary resource.",
      );
  }
}
