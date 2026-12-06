import { z } from "zod";
import { productSchema } from "./validation";

export const ACCOUNT_PAGE_MEDIA_KEY = "account-page-media";

export const accountPageMediaSchema = z.object({
  image: z.union([z.literal(""), productSchema.shape.image.max(2048)]),
  alt: z.string().trim().max(180).default(""),
});

export type AccountPageMedia = z.infer<typeof accountPageMediaSchema>;

export function defaultAccountPageMedia(): AccountPageMedia {
  return { image: "", alt: "" };
}
