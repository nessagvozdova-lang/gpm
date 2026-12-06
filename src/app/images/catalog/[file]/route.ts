import { readFile } from "node:fs/promises";
import { catalogPhotoPath } from "@/lib/catalog-photos";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const path = catalogPhotoPath((await params).file);
  if (!path) return new Response(null, { status: 404 });
  if (process.env.GPM_DEPLOY_TARGET === "cloudflare") {
    const cloud = process.env.CLOUDINARY_CLOUD_NAME || "";
    if (!/^[a-zA-Z0-9_-]+$/.test(cloud))
      return new Response(null, { status: 503 });
    const name = (await params).file;
    return Response.redirect(
      `https://res.cloudinary.com/${cloud}/image/upload/gpm-migrated/${name}`,
      307,
    );
  }
  try {
    return new Response(new Uint8Array(await readFile(path)), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return new Response(null, { status: 404 });
    throw error;
  }
}
