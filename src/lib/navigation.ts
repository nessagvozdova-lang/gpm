import type { Locale } from "./i18n";
import { savedProductText } from "./product-text";
import { translate } from "./localization";
import type { Category } from "./types";

export const storeNavigation = [
  ["Shop all", "/shop"],
  ["Suitcases", "/shop?category=suitcases"],
  ["Backpacks", "/shop?category=backpacks"],
  ["Hand luggage", "/shop?category=hand-luggage"],
  ["For sports", "/shop?category=sports-bags"],
  ["Travel bags", "/shop?category=travel-bags"],
] as const;

const hiddenCategorySlugs = new Set([
  "womens-bags",
  "mens-bags",
  "accessories",
]);

export function isStoreCategory({ slug }: { slug: string }) {
  return !hiddenCategorySlugs.has(slug);
}

export function collectionLabel(
  label: string,
  href: string,
  categories: Category[],
  locale: Locale,
) {
  const category = categories.find(
    (item) => href === `/shop?category=${item.slug}`,
  );
  return (
    (category && savedProductText(category, locale, "name")) ||
    translate(locale, label)
  );
}
