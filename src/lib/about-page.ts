import { z } from "zod";
import { type Locale } from "./i18n";
import { translate } from "./localization";
import { productSchema } from "./validation";
import { safeNext } from "./supabase/config";

export const ABOUT_PAGE_KEY = "about-page";
const short = z.string().trim().max(180);
const aboutTextSchema = z.object({
  eyebrow: short,
  heading: short.min(1),
  accent: short,
  introduction: z.string().trim().max(2000),
  photoAlt: short,
  storyEyebrow: short,
  storyHeading: short.min(1),
  storyFirst: z.string().trim().max(4000),
  storySecond: z.string().trim().max(4000),
  values: z
    .array(z.object({ title: short.min(1), body: z.string().trim().max(1500) }))
    .length(3),
  closingEyebrow: short,
  closingHeading: short.min(1),
  button: z.string().trim().min(1).max(100),
});
export const aboutPageSchema = z.object({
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
  text: z.object({
    ru: aboutTextSchema,
    ro: aboutTextSchema,
    en: aboutTextSchema,
  }),
});
export type AboutPage = z.infer<typeof aboutPageSchema>;
export type AboutText = AboutPage["text"][Locale];

export function defaultAboutPage(): AboutPage {
  const text = (locale: Locale): AboutText => {
    const tr = (value: string) => translate(locale, value);
    return {
      eyebrow: tr("WITH YOU SINCE 1995"),
      heading: tr("Quality,"),
      accent: tr("tested by time."),
      introduction: [
        tr(
          "Since 1995, we have helped customers choose bags, backpacks and luggage they can rely on.",
        ),
        tr("Routes change. Our commitment to quality stays the same."),
      ].join("\n"),
      photoAlt: tr("The GPM everyday collection in a sunlit interior"),
      storyEyebrow: tr("TRUST WE VALUE"),
      storyHeading: [tr("Good things last."), tr("So does trust.")].join("\n"),
      storyFirst: tr(
        "Over the years, GPM has earned customers’ trust by focusing on what matters: comfort, reliability and the quality of every detail. We want every purchase to bring satisfaction long after the day you choose it.",
      ),
      storySecond: tr(
        "We choose pieces for real life: everyday errands, work trips and journeys further afield. Thoughtful compartments, sturdy fittings and comfortable shapes help you move forward with confidence.",
      ),
      values: [
        {
          title: tr("Quality guides us."),
          body: tr(
            "We pay attention to materials, stitching and fittings. These details make a piece comfortable to use, day after day.",
          ),
        },
        {
          title: tr("Reliability on every route."),
          body: tr(
            "From a short trip to a long journey, your bag should be comfortable, spacious and ready for your pace.",
          ),
        },
        {
          title: tr("Trust that lasts."),
          body: tr(
            "We value your trust and work to earn it with every purchase. That commitment connects our story since 1995 with everything GPM offers today.",
          ),
        },
      ],
      closingEyebrow: tr("SINCE 1995"),
      closingHeading: tr("Choose something to stay with you."),
      button: tr("Find your companion"),
    };
  };
  return {
    image: "/images/hero-gpm.jpg",
    href: "/shop",
    text: { ru: text("ru"), ro: text("ro"), en: text("en") },
  };
}
