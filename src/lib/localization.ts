import { messages, type Locale } from "./i18n";
import ro from "./locales/ro.json";
import ru from "./locales/ru.json";

export const localeTag = (locale: string) =>
  locale === "ru" ? "ru-RU" : locale === "ro" ? "ro-RO" : "en-IE";
export const dictionaries: Record<"ro" | "ru", Record<string, string>> = {
  ro,
  ru,
};
const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
const english = Object.keys(messages.en) as (keyof typeof messages.en)[];
for (const locale of ["ro", "ru"] as const) {
  for (const key of english)
    dictionaries[locale][messages.en[key]] = messages[locale][key];
}
const translatedValues = {
  ro: new Set(Object.values(dictionaries.ro)),
  ru: new Set(Object.values(dictionaries.ru)),
};
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const templates = Object.keys(ro)
  .filter((key) => /\{\d+\}/.test(key))
  .sort(
    (a, b) =>
      b.replace(/\{\d+\}/g, "").length - a.replace(/\{\d+\}/g, "").length,
  )
  .map((key) => ({
    key,
    regex: new RegExp(
      "^" +
        key
          .split(/(\{\d+\})/)
          .map((part) => (/^\{\d+\}$/.test(part) ? "(.+?)" : escape(part)))
          .join("") +
        "$",
    ),
    slots: [...key.matchAll(/\{(\d+)\}/g)].map((match) => match[1]),
  }));
const statusKeys = [
  "placed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
  "awaiting payment",
  "pending",
  "paid",
  "failed",
  "refund pending",
  "refund failed",
  "cod",
  "card",
  "standard",
  "express",
];

export function hasTranslation(text: string) {
  return (
    (normalize(text) in ro && normalize(text) in ru) ||
    english.some((key) => messages.en[key] === normalize(text))
  );
}

/** Translate display copy only; identifiers and customer-authored content stay intact. */
export function translate<T>(locale: Locale, value: T, depth = 0): T {
  if (Array.isArray(value))
    return value.map((item) => translate(locale, item, depth)) as T;
  if (typeof value !== "string" || locale === "en" || depth > 5) return value;
  const text = normalize(value);
  // Shared controls can receive copy already translated by their parent.
  // For example Romanian "Cod" (code) is not the payment-provider ID "cod".
  if (translatedValues[locale].has(text)) return value;
  if (/^\d+(?:\s*[×x]\s*\d+)*\s*cm$/.test(text))
    return text.replace(/cm$/, locale === "ru" ? "см" : "cm") as T;
  if (/^\d+\s*L$/.test(text))
    return text.replace(/L$/, locale === "ru" ? "л" : "l") as T;
  const dictionary = dictionaries[locale];
  let translated = dictionary[text];
  const status = text.toLowerCase().replaceAll("_", " ");
  if (
    !translated &&
    (statusKeys.includes(status) || text === text.toUpperCase())
  )
    translated =
      dictionary[status] ||
      dictionary[status[0]?.toUpperCase() + status.slice(1)];
  if (
    !translated &&
    /^(Too (?:small|big):|Invalid (?:input|option|string|type|UUID|URL|uuid|format)|Expected )/.test(
      text,
    )
  )
    translated = dictionary["Please check your details."];
  if (!translated && /^[a-z]/.test(text)) {
    const title = text[0].toUpperCase() + text.slice(1);
    if (dictionary[title])
      translated =
        dictionary[title][0].toLowerCase() + dictionary[title].slice(1);
  }
  if (!translated) {
    for (const template of templates) {
      // This broad image-alt pattern must not reinterpret arbitrary customer prose.
      if (template.key === "{0} in {1}" && !/^(The |GPM )/.test(text)) continue;
      const match = template.regex.exec(text);
      if (!match) continue;
      const slots = Object.fromEntries(
        template.slots.map((slot, index) => [
          slot,
          translate(locale, match[index + 1], depth + 1),
        ]),
      );
      translated = dictionary[template.key].replace(
        /\{(\d+)\}/g,
        (_, slot: string) => slots[slot],
      );
      break;
    }
  }
  if (!translated) return value;
  return ((value.match(/^\s*/)?.[0] || "") +
    translated +
    (value.match(/\s*$/)?.[0] || "")) as T;
}

export function validationText(locale: Locale, validity: ValidityState) {
  if (validity.valueMissing) return translate(locale, "Fill in this field.");
  if (validity.typeMismatch) return translate(locale, "Invalid email address");
  return translate(locale, "Enter a valid value.");
}

export type CountNoun = "pieces" | "colours" | "reviews" | "stars";
export function formatCount(locale: Locale, count: number, noun: CountNoun) {
  const forms = {
    en: {
      pieces: ["piece", "pieces", "pieces"],
      colours: ["colour", "colours", "colours"],
      reviews: ["verified review", "verified reviews", "verified reviews"],
      stars: ["star", "stars", "stars"],
    },
    ro: {
      pieces: ["produs", "produse", "produse"],
      colours: ["culoare", "culori", "culori"],
      reviews: [
        "recenzie verificată",
        "recenzii verificate",
        "recenzii verificate",
      ],
      stars: ["stea", "stele", "stele"],
    },
    ru: {
      pieces: ["товар", "товара", "товаров"],
      colours: ["цвет", "цвета", "цветов"],
      reviews: [
        "подтверждённый отзыв",
        "подтверждённых отзыва",
        "подтверждённых отзывов",
      ],
      stars: ["звезда", "звезды", "звёзд"],
    },
  };
  const rule = new Intl.PluralRules(localeTag(locale)).select(count);
  const word = forms[locale][noun][rule === "one" ? 0 : rule === "few" ? 1 : 2];
  const connector =
    locale === "ro" && count > 0 && (count % 100 >= 20 || count % 100 === 0)
      ? " de "
      : " ";
  return `${new Intl.NumberFormat(localeTag(locale)).format(count)}${connector}${word}`;
}
