import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { unprotectBuffer } from "./archive.mjs";
const a = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i].replace(/^--/, "");
  a[k] =
    process.argv[i + 1]?.startsWith("--") || !process.argv[i + 1]
      ? true
      : process.argv[++i];
}
if (!a["backup-root"] || !a["key-file"])
  throw Error("Set --backup-root and --key-file");
const root = resolve(a["backup-root"]);
const key = Buffer.from(
  (await readFile(a["key-file"], "utf8")).trim(),
  "base64",
);
const config = JSON.parse(
  unprotectBuffer(
    await readFile(join(root, "database/private-config.enc")),
    key,
  ),
);
const openpgp = await import(
  pathToFileURL(join(root, "tools/openpgp/openpgp.min.mjs"))
);
const { data } = await openpgp.decrypt({
  message: await openpgp.readMessage({
    binaryMessage: new Uint8Array(
      await readFile(join(root, "database/auth-recovery.pgp")),
    ),
  }),
  decryptionKeys: await openpgp.readPrivateKey({
    armoredKey: config.authPrivateKey,
  }),
});
const auth = JSON.parse(data);
if (!a["apply-private"]) {
  console.log(
    JSON.stringify({
      privateFiles: Object.keys(config.files).length,
      authUsers: auth.tables["auth.users"].length,
      profiles: auth.tables["public.gpm_profiles"].length,
      written: false,
    }),
  );
  process.exit(0);
}
if (!a.output) throw Error("Set a new --output directory");
const out = resolve(a.output);
await mkdir(out, { recursive: false, mode: 0o700 });
for (const [name, encoded] of Object.entries(config.files)) {
  const file = resolve(out, "project", name);
  if (!file.startsWith(join(out, "project") + "/"))
    throw Error("Unsafe config path");
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, Buffer.from(encoded, "base64"), {
    mode: 0o600,
    flag: "wx",
  });
}
const ident = (s) => '"' + s.replaceAll('"', '""') + '"';
const literal = (s) => "'" + s.replaceAll("'", "''") + "'";
let sql =
  "BEGIN;\nDO $$ BEGIN IF EXISTS (SELECT 1 FROM auth.users) OR EXISTS (SELECT 1 FROM public.gpm_profiles) THEN RAISE EXCEPTION 'Restore only into an empty, compatible Supabase Auth project'; END IF; END $$;\n";
for (const name of ["auth.users", "auth.identities", "public.gpm_profiles"]) {
  const rows = auth.tables[name] || [];
  if (!rows.length) continue;
  const [schema, table] = name.split(".");
  const columns =
    schema === "auth"
      ? auth.authColumns
          .filter((c) => c.table === table && c.generated === "NEVER")
          .map((c) => c.column)
      : ["user_id", "display_name", "role", "created_at"];
  const target = ident(schema) + "." + ident(table),
    list = columns.map(ident).join(",");
  sql += `INSERT INTO ${target} (${list}) SELECT ${list} FROM jsonb_populate_recordset(NULL::${target}, ${literal(JSON.stringify(rows))}::jsonb);\n`;
}
sql += "COMMIT;\n";
await writeFile(join(out, "auth-restore.sql"), sql, {
  mode: 0o600,
  flag: "wx",
});
console.log(
  JSON.stringify({
    written: true,
    directory: out,
    privateValuesPrinted: false,
    authRestoreExecuted: false,
  }),
);
