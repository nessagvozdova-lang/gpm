import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  digest,
  privateJson,
  readBackup,
  requireWriteApproval,
  replacePhotos,
  validatePhotoMap,
} from "./common.mjs";
import { transferPhotos } from "./photos.mjs";

test("photo transfer resumes safely and rejects corrupted backups", async () => {
  const directory = await mkdtemp(join(tmpdir(), "gpm-transfer-test-"));
  try {
    const bytes = Buffer.from("synthetic image fixture");
    const sha256 = digest(bytes);
    const file = sha256 + ".webp";
    const url = "/images/catalog/" + file;
    const sqlite = Buffer.from("synthetic SQLite backup fixture");
    const snapshot = {
      version: 1,
      schemaHash: digest(await readFile("prisma/postgresql/schema.prisma")),
      tables: [],
      photos: { [url]: { file, sha256 } },
    };
    await mkdir(join(directory, "photos"));
    await writeFile(join(directory, "photos", file), bytes);
    await writeFile(join(directory, "store.db"), sqlite);
    await privateJson(join(directory, "snapshot.json"), snapshot);
    await privateJson(join(directory, "backup.json"), {
      sqliteHash: digest(sqlite),
      snapshotHash: digest(await readFile(join(directory, "snapshot.json"))),
    });
    let uploads = 0;
    const uploader = async (_file, options) => {
      uploads++;
      assert.equal(options.publicId, "gpm-migrated/" + sha256);
      assert.equal(options.overwrite, false);
      return {
        secure_url:
          "https://res.cloudinary.com/qa/image/upload/gpm-migrated/" + file,
      };
    };
    assert.equal((await transferPhotos(directory, { uploader })).pending, 1);
    assert.equal(uploads, 0);
    await transferPhotos(directory, { apply: true, uploader });
    assert.equal(
      (await transferPhotos(directory, { apply: true, uploader })).pending,
      0,
    );
    assert.equal(uploads, 1);
    const map = JSON.parse(
      await readFile(join(directory, "cloudinary-map.json")),
    );
    validatePhotoMap(snapshot, map);
    const value = {
      image: url,
      gallery: [url],
      nested: { description: "photo " + url },
    };
    const replaced = replacePhotos(value, map);
    assert.equal(replaced.image, map[url].url);
    assert.equal(replaced.gallery[0], map[url].url);
    assert.ok(replaced.nested.description.endsWith(map[url].url));
    assert.throws(() => replacePhotos(value, {}), /not been transferred/);
    await writeFile(join(directory, "photos", file), "changed photo");
    await assert.rejects(
      () => transferPhotos(directory, { apply: true, uploader }),
      /checksum/,
    );
    await writeFile(join(directory, "snapshot.json"), "{}");
    await assert.rejects(() => readBackup(directory), /checksum/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("production writes need explicit operator acknowledgement", () => {
  assert.throws(() => requireWriteApproval({ apply: true }), /environment/);
  assert.throws(
    () => requireWriteApproval({ environment: "production" }),
    /confirm-production/,
  );
  requireWriteApproval({
    environment: "production",
    "confirm-production": true,
  });
  requireWriteApproval({ environment: "staging" });
});
