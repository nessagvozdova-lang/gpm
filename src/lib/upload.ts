import sharp from "sharp";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { catalogPhotoPath } from "./catalog-photos";
import { uploadCloudinary } from "./cloudinary";
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export async function validateImage(file: File) {
  if (!file.size || file.size > MAX_IMAGE_BYTES)
    throw new Error("Use an image between 1 byte and 8 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const jpeg =
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;
  const png = bytes
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp =
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP";
  if (!(
    (file.type === "image/jpeg" && jpeg) ||
    (file.type === "image/png" && png) ||
    (file.type === "image/webp" && webp)
  ))
    throw new Error("Choose a valid JPEG, PNG or WebP image.");
  try {
    const metadata = await sharp(bytes, {
      limitInputPixels: 25000000,
    }).metadata();
    if (
      !metadata.width ||
      !metadata.height ||
      !["jpeg", "png", "webp"].includes(metadata.format)
    )
      throw new Error("Invalid image");
  } catch {
    throw new Error("Choose a valid, decodable JPEG, PNG or WebP image.");
  }
  return bytes;
}
export async function uploadImage(file: File) {
  const bytes = await validateImage(file);
  const cloud = process.env.CLOUDINARY_CLOUD_NAME,
    key = process.env.CLOUDINARY_API_KEY,
    secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud || !key || !secret) {
    let photo: Buffer;
    try {
      photo = await sharp(bytes, { limitInputPixels: 25000000 })
        .rotate()
        .resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 86 })
        .toBuffer();
    } catch {
      throw new Error("Choose a valid, decodable JPEG, PNG or WebP image.");
    }
    const filename = createHash("sha256").update(photo).digest("hex") + ".webp";
    const path = catalogPhotoPath(filename)!;
    const temporary = path + "." + randomUUID() + ".tmp";
    try {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(temporary, photo, { flag: "wx" });
      await rename(temporary, path);
    } catch {
      await rm(temporary, { force: true }).catch(() => {});
      throw new Error("Could not save the photo. Try again.");
    }
    return { secure_url: "/images/catalog/" + filename };
  }
  return uploadCloudinary(file);
}
