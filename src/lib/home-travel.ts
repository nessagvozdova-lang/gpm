import { z } from "zod";
import { type Locale } from "./i18n";
import { translate } from "./localization";
import { productSchema } from "./validation";
import { safeNext } from "./supabase/config";

export const HOME_TRAVEL_KEY = "home-travel";
const textSchema = z.object({
  eyebrow: z.string().trim().max(120),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(600),
  button: z.string().trim().min(1).max(100),
  photoAlt: z.string().trim().max(180),
});
export const homeTravelSchema = z.object({
  image: productSchema.shape.image.max(2048),
  href: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .refine(
      (value) => safeNext(value, "") === value,
      "Choose a page within this store.",
    ),
  active: z.boolean(),
  text: z.object({ ru: textSchema, ro: textSchema, en: textSchema }),
});
export type HomeTravel = z.infer<typeof homeTravelSchema>;
export type LegacyTravel = {
  title: string;
  text: string;
  href: string;
  active: boolean;
};

export function defaultHomeTravel(banner?: LegacyTravel | null): HomeTravel {
  const text = (locale: Locale) => ({
    eyebrow: translate(locale, "THE ART OF GOING PLACES"),
    title: translate(
      locale,
      banner?.title || "A little further. A little lighter.",
    ),
    description: [
      translate(
        locale,
        banner?.text || "Meet the pieces made for your next chapter.",
      ),
      translate(locale, "Quietly practical. Unmistakably yours."),
    ].join(" "),
    button: translate(locale, "Discover the travel edit"),
    photoAlt: translate(
      locale,
      "Espresso leather GPM weekender, ready for a change of scenery",
    ),
  });
  return {
    image: "/images/weekender-gpm.jpg",
    href: safeNext(banner?.href ?? null, "/shop?category=travel-bags"),
    active: banner?.active ?? true,
    text: { ru: text("ru"), ro: text("ro"), en: text("en") },
  };
}
