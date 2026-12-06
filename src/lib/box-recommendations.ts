import { z } from "zod";

export const BOX_RECOMMENDATION_PREFIX = "product-box:";
export const boxRecommendationKey = (id: string) =>
  BOX_RECOMMENDATION_PREFIX + id;
export const recommendationColor = (color: string) =>
  color.trim().toLowerCase();
export const boxRulesSchema = z
  .array(
    z.object({
      color: z.string().min(1).max(40),
      variantId: z.string().min(1).max(200),
    }),
  )
  .max(40);
export type BoxRule = z.infer<typeof boxRulesSchema>[number];
export function readBoxRules(value: unknown): BoxRule[] {
  const parsed = boxRulesSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}
export function hasCategory(
  product: { category: { slug: string }; categories?: { slug: string }[] },
  slug: string,
) {
  return [product.category, ...(product.categories ?? [])].some(
    (category) => category.slug === slug,
  );
}
export type RecommendedBox = {
  color: string;
  variantId: string;
  product: import("./types").Product;
};
