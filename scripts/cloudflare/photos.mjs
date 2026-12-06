import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { uploadCloudinary } from "../../src/lib/cloudinary.ts";
import {
  argumentsFor,
  loadMigrationEnv,
  requireWriteApproval,
  readJson,
  readBackup,
  validatePhotoMap,
  privateJson,
  digest,
} from "./common.mjs";

export async function transferPhotos(
  directory,
  { apply = false, uploader = uploadCloudinary } = {},
) {
  const snapshot = await readBackup(directory);
  const mapPath = join(directory, "cloudinary-map.json");
  let map;
  try {
    map = await readJson(mapPath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    map = {};
  }
  for (const [url, photo] of Object.entries(snapshot.photos)) {
    const bytes = await readFile(join(directory, "photos", photo.file));
    if (digest(bytes) !== photo.sha256)
      throw new Error("Backup photo checksum failed.");
    if (map[url]) {
      if (map[url].sha256 !== photo.sha256)
        throw new Error("Photo mapping checksum conflict.");
      validatePhotoMap({ photos: { [url]: photo } }, map);
      continue;
    }
    if (!apply) continue;
    const result = await uploader(
      new File([bytes], photo.file, { type: "image/webp" }),
      {
        publicId: "gpm-migrated/" + photo.sha256,
        overwrite: false,
      },
    );
    map[url] = { url: result.secure_url, sha256: photo.sha256 };
    await privateJson(mapPath, map);
  }
  return {
    total: Object.keys(snapshot.photos).length,
    completed: Object.keys(map).length,
    pending: Object.keys(snapshot.photos).filter((url) => !map[url]).length,
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(import.meta.filename)
) {
  const args = argumentsFor();
  if (!args.backup)
    throw new Error("Set --backup to the exported backup directory.");
  if (args.apply) requireWriteApproval(args);
  loadMigrationEnv();
  console.log(
    JSON.stringify(
      await transferPhotos(resolve(args.backup), { apply: !!args.apply }),
    ),
  );
}
