import { resolve, join } from "node:path";
import {
  argumentsFor,
  loadMigrationEnv,
  readJson,
  readBackup,
  validatePhotoMap,
} from "./common.mjs";
import { targetClient } from "./target.mjs";
import { verifySnapshot } from "./transfer.mjs";

const args = argumentsFor();
if (!args.backup)
  throw new Error("Set --backup to the exported backup directory.");
loadMigrationEnv();
const directory = resolve(args.backup);
const snapshot = await readBackup(directory);
let map = {};
try {
  map = await readJson(join(directory, "cloudinary-map.json"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
validatePhotoMap(snapshot, map);
const client = await targetClient();
try {
  const result = await verifySnapshot(client, snapshot, map);
  for (const photo of Object.values(map)) {
    const response = await fetch(photo.url, { method: "HEAD" });
    if (!response.ok) throw new Error("An uploaded photograph is unavailable.");
  }
  console.log(
    JSON.stringify(
      { verified: result, photos: Object.keys(map).length },
      null,
      2,
    ),
  );
} finally {
  await client.end();
}
