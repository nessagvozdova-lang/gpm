import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const source = "public/images/gpm-brand-logo.jpg";
const { width, height } = await sharp(source).metadata();
// Trim excess background while preserving the complete oval logo.
const side = Math.floor(Math.min(width, height) * 0.88);
const logo = sharp(source).extract({
  left: Math.floor((width - side) / 2),
  top: Math.floor((height - side) / 2),
  width: side,
  height: side,
});
const png = (size) => logo.clone().resize(size, size).ensureAlpha().png().toBuffer();
await writeFile("src/app/icon.png", await png(192));
await writeFile("src/app/apple-icon.png", await png(180));

const sizes = [16, 32, 48, 64, 128, 256];
const images = await Promise.all(sizes.map(png));
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
for (let index = 0; index < sizes.length; index++) {
  const entry = 6 + index * 16;
  header[entry] = header[entry + 1] = sizes[index] % 256;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(images[index].length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += images[index].length;
}
await writeFile("src/app/favicon.ico", Buffer.concat([header, ...images]));
