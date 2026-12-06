import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  open,
  readFile,
  writeFile,
  appendFile,
  rename,
  rm,
  mkdir,
  readdir,
  stat,
} from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve, join, dirname } from "node:path";
import { pathToFileURL } from "node:url";
const run = promisify(execFile);
const magic = Buffer.from("GPMBACKUP1\n");
export function protectBuffer(data, key) {
  const iv = randomBytes(12),
    header = Buffer.concat([magic, iv]);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(header);
  return Buffer.concat([
    header,
    cipher.update(data),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
export function unprotectBuffer(data, key) {
  if (!data.subarray(0, magic.length).equals(magic))
    throw Error("Invalid encrypted payload");
  const header = data.subarray(0, magic.length + 12),
    decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      header.subarray(magic.length),
    );
  decipher.setAAD(header);
  decipher.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([
    decipher.update(data.subarray(header.length, data.length - 16)),
    decipher.final(),
  ]);
}
export async function hashFile(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
export async function fileManifest(directory, prefix = "") {
  const result = [];
  for (const entry of await readdir(join(directory, prefix), {
    withFileTypes: true,
  })) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory())
      result.push(...(await fileManifest(directory, path)));
    else if (entry.isFile()) {
      const info = await stat(join(directory, path));
      result.push({
        path,
        bytes: info.size,
        sha256: await hashFile(join(directory, path)),
      });
    } else throw Error("Backup must contain regular files only: " + path);
  }
  return result.sort((a, b) => a.path.localeCompare(b.path));
}
export async function sealBackup(directory, archive, keyFile, providedKey) {
  const tar = archive + ".tar.gz";
  await run("/usr/bin/tar", ["-czf", tar, "-C", directory, "."]);
  const key = providedKey || randomBytes(32),
    iv = randomBytes(12);
  const header = Buffer.concat([magic, iv]);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(header);
  if (!providedKey)
    await writeFile(keyFile, key.toString("base64") + "\n", {
      mode: 0o600,
      flag: "wx",
    });
  await writeFile(archive + ".tmp", header, { mode: 0o600, flag: "wx" });
  await pipeline(
    createReadStream(tar),
    cipher,
    createWriteStream(archive + ".tmp", { flags: "a", mode: 0o600 }),
  );
  await appendFile(archive + ".tmp", cipher.getAuthTag());
  await rename(archive + ".tmp", archive);
  await rm(tar);
  return { sha256: await hashFile(archive), bytes: (await stat(archive)).size };
}
export async function restoreBackup(archive, keyFile, output, extract) {
  const info = await stat(archive);
  if (info.size < magic.length + 28) throw Error("Invalid archive");
  const handle = await open(archive);
  let header, tag;
  try {
    header = Buffer.alloc(magic.length + 12);
    tag = Buffer.alloc(16);
    await handle.read(header, 0, header.length, 0);
    await handle.read(tag, 0, 16, info.size - 16);
  } finally {
    await handle.close();
  }
  if (!header.subarray(0, magic.length).equals(magic))
    throw Error("Unsupported archive format");
  const key = Buffer.from((await readFile(keyFile, "utf8")).trim(), "base64");
  if (key.length !== 32) throw Error("Invalid recovery key");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    header.subarray(magic.length),
  );
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  await mkdir(dirname(resolve(output)), { recursive: true, mode: 0o700 });
  const temporary = output + ".tmp-" + randomBytes(6).toString("hex");
  try {
    await pipeline(
      createReadStream(archive, { start: header.length, end: info.size - 17 }),
      decipher,
      createWriteStream(temporary, { mode: 0o600, flags: "wx" }),
    );
    await readFile(output).then(
      () => {
        throw Error("Output already exists");
      },
      (e) => {
        if (e.code !== "ENOENT") throw e;
      },
    );
    await rename(temporary, output);
  } catch (e) {
    await rm(temporary, { force: true });
    throw e;
  }
  if (extract) {
    const target = resolve(extract);
    await mkdir(target, { recursive: true, mode: 0o700 });
    if ((await readdir(target)).length)
      throw Error("Extract directory must be empty");
    const { stdout } = await run("/usr/bin/tar", ["-tzf", output], {
      maxBuffer: 8e6,
    });
    if (
      stdout
        .split("\n")
        .some((p) => p.startsWith("/") || p.split("/").includes(".."))
    )
      throw Error("Unsafe archive paths");
    await run("/usr/bin/tar", ["-xzf", output, "-C", target]);
    const manifest = JSON.parse(
      await readFile(join(target, "manifest.json"), "utf8"),
    );
    for (const f of manifest.files) {
      const file = resolve(target, f.path);
      if (!file.startsWith(target + "/")) throw Error("Unsafe manifest path");
      if (
        (await stat(file)).size !== f.bytes ||
        (await hashFile(file)) !== f.sha256
      )
        throw Error("Backup checksum mismatch: " + f.path);
    }
    return { verifiedFiles: manifest.files.length };
  }
  return { decrypted: true };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const a = {};
  for (let i = 2; i < process.argv.length; i += 2)
    a[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
  if (!a.archive || !a["key-file"] || !a.output)
    throw Error(
      "Usage: node restore-backup.mjs --archive FILE --key-file FILE --output restored.tar.gz [--extract EMPTY_DIRECTORY]",
    );
  console.log(
    JSON.stringify(
      await restoreBackup(a.archive, a["key-file"], a.output, a.extract),
    ),
  );
}
