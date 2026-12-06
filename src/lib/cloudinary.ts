import { createHash } from "node:crypto";
import { localIntegrationEndpoint } from "./integration-endpoint";

export async function uploadCloudinary(
  file: File,
  options: { publicId?: string; overwrite?: boolean } = {},
) {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME || "";
  const key = process.env.CLOUDINARY_API_KEY || "";
  const secret = process.env.CLOUDINARY_API_SECRET || "";
  if (!/^[a-zA-Z0-9_-]+$/.test(cloud) || !key || !secret)
    throw new Error("Image storage is not configured.");
  const parameters: Record<string, string> = {
    timestamp: String(Math.floor(Date.now() / 1000)),
    allowed_formats: "jpg,png,webp",
    ...(options.publicId
      ? { public_id: options.publicId }
      : { folder: "gpm-products" }),
    ...(options.overwrite === undefined
      ? {}
      : { overwrite: String(options.overwrite) }),
  };
  const signature = createHash("sha256")
    .update(
      Object.keys(parameters)
        .sort()
        .map((name) => `${name}=${parameters[name]}`)
        .join("&") + secret,
    )
    .digest("hex");
  const data = new FormData();
  data.set("file", file);
  for (const [name, value] of Object.entries({
    ...parameters,
    signature,
    api_key: key,
  }))
    data.set(name, value);
  const override = localIntegrationEndpoint(
    process.env.CLOUDINARY_API_BASE_URL,
    cloud === "qa" && key.startsWith("qa"),
  );
  const response = await fetch(
    `${override?.origin || "https://api.cloudinary.com"}/v1_1/${cloud}/image/upload`,
    { method: "POST", body: data, signal: AbortSignal.timeout(30000) },
  );
  if (!response.ok)
    throw new Error("The image service is unavailable. Please try again.");
  const result = await response.json();
  if (
    typeof result.secure_url !== "string" ||
    !result.secure_url.startsWith("https://res.cloudinary.com/")
  )
    throw new Error("The image service returned an invalid image.");
  return { secure_url: result.secure_url as string };
}
