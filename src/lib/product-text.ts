import type { Locale } from "./i18n";
import { translate } from "./localization";

const languageSuffix = { ru: "Ru", ro: "Ro", en: "En" } as const;
export type ProductField = "name" | "description" | "material" | "dimensions";
type Field = ProductField | "color" | "size" | "alt";
type LocalizedField = `${Field}${(typeof languageSuffix)[Locale]}`;
export type ProductTranslations = Partial<
  Record<LocalizedField, string | null>
>;

export function localizedField(field: Field, locale: Locale): LocalizedField {
  return `${field}${languageSuffix[locale]}`;
}

export function sourceLanguage(value: string): Locale {
  return /[а-яё]/i.test(value) ? "ru" : /[ăâîșț]/i.test(value) ? "ro" : "en";
}

// Older catalogue entries use the original string and the UI dictionary.
export function editableProductText(
  item: ProductTranslations & Partial<Record<Field, string>>,
  locale: Locale,
  field: Field,
  source = sourceLanguage(item[field] ?? ""),
) {
  if (
    Object.keys(languageSuffix).some((code) =>
      savedProductText(item, code as Locale, field),
    )
  )
    return savedProductText(item, locale, field);
  const original = item[field] ?? "";
  const legacy = translate(locale, original);
  return locale === source || legacy !== original ? legacy : "";
}

export function savedProductText(
  product: ProductTranslations,
  locale: Locale,
  field: Field,
) {
  return product[`${field}${languageSuffix[locale]}`]?.trim() ?? "";
}

export function productText(
  product: ProductTranslations & Partial<Record<Field, string>>,
  locale: Locale,
  field: Field,
) {
  return (
    savedProductText(product, locale, field) ||
    translate(locale, product[field] ?? "")
  );
}
