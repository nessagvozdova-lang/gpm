import { z } from "zod";
import { messages, type Locale } from "./i18n";
import { translate } from "./localization";
import { productText, type ProductTranslations } from "./product-text";
import { productSchema } from "./validation";

export const HOME_HERO_KEY = "home-hero";

const heroTextSchema = z.object({
  heading: z.string().trim().min(1).max(60),
  accent: z.string().trim().max(60),
  description: z.string().trim().max(450),
  aboutLabel: z.string().trim().min(1).max(60),
  photoTitle: z.string().trim().min(1).max(80),
  photoSubtitle: z.string().trim().max(120),
  photoAlt: z.string().trim().max(180),
});

export const homeHeroSchema = z.object({
  image: productSchema.shape.image.max(2048),
  productSlug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(150)
    .nullable(),
  text: z.object({
    ru: heroTextSchema,
    ro: heroTextSchema,
    en: heroTextSchema,
  }),
});

export type HomeHero = z.infer<typeof homeHeroSchema>;

export function defaultHomeHero(
  milano?: ProductTranslations & { name: string },
): HomeHero {
  const text = (locale: Locale) => ({
    heading: messages[locale].hero,
    accent: messages[locale].heroAccent,
    description: messages[locale].heroText,
    aboutLabel: messages[locale].discover,
    photoTitle: milano
      ? productText(milano, locale, "name").slice(0, 80)
      : translate(locale, "The Milano Tote"),
    photoSubtitle: translate(locale, "Your everyday, elevated."),
    photoAlt: translate(
      locale,
      "Cognac leather GPM tote on a sunlit travertine ledge",
    ),
  });
  return {
    image: "/images/hero-gpm.jpg",
    productSlug: milano ? "the-milano-tote" : null,
    text: { ru: text("ru"), ro: text("ro"), en: text("en") },
  };
}
