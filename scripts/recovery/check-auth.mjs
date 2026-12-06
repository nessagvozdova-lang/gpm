import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as openpgp from "../../.dev/recovery-tools/node_modules/openpgp/dist/node/openpgp.min.mjs";
import { unprotectBuffer } from "./archive.mjs";
const { directory } = JSON.parse(
  await readFile(".dev/full-backup-target.json", "utf8"),
);
const key = Buffer.from(
  (await readFile(join(directory, "GPM-recovery-key.txt"), "utf8")).trim(),
  "base64",
);
const config = JSON.parse(
  unprotectBuffer(await readFile(join(directory, "private-config.enc")), key),
);
const privateKey = await openpgp.readPrivateKey({
  armoredKey: config.authPrivateKey,
});
const message = await openpgp.readMessage({
  binaryMessage: new Uint8Array(
    await readFile(join(directory, "auth-recovery.pgp")),
  ),
});
const { data } = await openpgp.decrypt({ message, decryptionKeys: privateKey });
const snapshot = JSON.parse(data);
const report = {
  capturedAt: snapshot.capturedAt,
  counts: Object.fromEntries(
    Object.entries(snapshot.tables).map(([k, v]) => [k, v.length]),
  ),
  storageObjects: snapshot.storageObjectCount,
  encryptedExportVerified: true,
  plaintextAuthWrittenToDisk: false,
};
await writeFile(
  join(directory, "auth-report.json"),
  JSON.stringify(report, null, 2),
  { mode: 0o600 },
);
console.log(JSON.stringify(report));
