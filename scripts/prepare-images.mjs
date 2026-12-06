import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
import { readFile, writeFile, copyFile, mkdir } from "node:fs/promises";
const paths = JSON.parse(await readFile(process.argv[2], "utf8"));
await mkdir("../.oil-ui/gpm-store/generated-originals", { recursive: true });
for (const [name, path] of Object.entries(paths)) {
  await copyFile(path, `../.oil-ui/gpm-store/generated-originals/${name}.png`);
  await sharp(path)
    .resize({ width: name === "hero" ? 1600 : 900, withoutEnlargement: true })
    .jpeg({ quality: 87, mozjpeg: true })
    .toFile(`public/images/${name}-gpm.jpg`);
}
