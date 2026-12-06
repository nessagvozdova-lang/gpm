import { join, resolve } from "node:path";

export function catalogPhotoPath(file: string) {
  if (!/^[a-f0-9]{64}\.webp$/.test(file)) return null;
  const directory = process.env.GPM_PRODUCT_IMAGE_DIR || ".data/product-images";
  return join(resolve(directory), file);
}
