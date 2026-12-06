import type { Category } from "./types";

export function productCategories(product: {
  category: Category;
  categories?: Category[];
}) {
  return [
    ...new Map(
      [product.category, ...(product.categories ?? [])].map((category) => [
        category.id,
        category,
      ]),
    ).values(),
  ];
}
