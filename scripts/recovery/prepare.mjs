import { mkdir, writeFile, readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { resolve, join } from "node:path";
import * as openpgp from "../../.dev/recovery-tools/node_modules/openpgp/dist/node/openpgp.min.mjs";
import { protectBuffer } from "./archive.mjs";
const root = resolve(
  "../backups/GPM-" + new Date().toISOString().replaceAll(":", "-"),
);
await mkdir(root, { recursive: true, mode: 0o700 });
const key = randomBytes(32);
await writeFile(
  join(root, "GPM-recovery-key.txt"),
  key.toString("base64") + "\n",
  { mode: 0o600, flag: "wx" },
);
const pgp = await openpgp.generateKey({
  type: "rsa",
  rsaBits: 3072,
  userIDs: [{ name: "GPM recovery backup" }],
  format: "armored",
  config: { v6Keys: false },
});
await writeFile(join(root, "auth-public-key.asc"), pgp.publicKey, {
  mode: 0o600,
});
const configs = {};
for (const file of [
  ".env",
  ".env.cloudflare",
  ".env.migration",
  ".dev.vars",
  ".dev/worker-production-secrets.json",
  ".dev/database-server-credentials.json",
  ".dev/hyperdrive.json",
  ".dev/google-verification.json",
]) {
  try {
    configs[file] = (await readFile(file)).toString("base64");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
const privateData = { files: configs, authPrivateKey: pgp.privateKey };
await writeFile(
  join(root, "private-config.enc"),
  protectBuffer(Buffer.from(JSON.stringify(privateData)), key),
  { mode: 0o600 },
);
await writeFile(
  ".dev/full-backup-target.json",
  JSON.stringify({ directory: root }),
  { mode: 0o600 },
);
console.log(
  JSON.stringify({
    directory: root,
    privateFiles: Object.keys(configs).length,
    privateDataEncrypted: true,
  }),
);
