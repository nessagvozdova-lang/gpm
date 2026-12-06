import { imageSize } from "image-size";
import { uploadCloudinary } from "./cloudinary";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export async function validateImage(file: File) {
  if (!file.size || file.size > MAX_IMAGE_BYTES)
    throw new Error("Use an image between 1 byte and 8 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const image = imageSize(bytes);
    const expected: Record<string, string> = {
      jpg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
    };
    if (
      !image.width ||
      !image.height ||
      image.width * image.height > 25000000 ||
      expected[image.type || ""] !== file.type
    )
      throw new Error("Invalid image");
  } catch {
    throw new Error("Choose a valid, decodable JPEG, PNG or WebP image.");
  }
  return bytes;
}
export async function uploadImage(file: File) {
  await validateImage(file);
  // Cloudinary performs full image decoding and persistent storage.
  return uploadCloudinary(file);
}
