import { resolve, join } from "node:path";
import {
  argumentsFor,
  loadMigrationEnv,
  requireWriteApproval,
  readJson,
  readBackup,
  validatePhotoMap,
  privateJson,
} from "./common.mjs";
import { targetClient, backupTarget } from "./target.mjs";
import { transferSnapshot } from "./transfer.mjs";

const args = argumentsFor();
if (!args.backup)
  throw new Error("Set --backup to the exported backup directory.");
loadMigrationEnv();
if (args.apply) requireWriteApproval(args);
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
  // Read-only preflight also checks primary-key conflicts before taking a backup.
  const plan = await transferSnapshot(client, snapshot, map);
  if (!args.apply)
    console.log(JSON.stringify({ mode: "read-only", plan }, null, 2));
  else {
    const backup = await backupTarget(directory);
    const result = await transferSnapshot(client, snapshot, map, {
      apply: true,
    });
    await privateJson(join(directory, "transfer-receipt.json"), {
      at: new Date().toISOString(),
      targetBackup: backup,
      result,
    });
    console.log(JSON.stringify({ mode: "applied", backup, result }, null, 2));
  }
} finally {
  await client.end();
}
