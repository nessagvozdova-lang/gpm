import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { productInclude } from "./commerce";
import {
  boxRecommendationKey,
  readBoxRules,
  recommendationColor,
  hasCategory,
} from "./box-recommendations";

export class BoxRecommendationError extends Error {}

export async function saveBoxRecommendations(
  tx: Prisma.TransactionClient,
  productId: string,
  categoryIds: string[],
  variants: { color: string; recommendedBoxVariantId?: string | null }[],
) {
  const suitcase = await tx.category.findFirst({
    where: { id: { in: categoryIds }, slug: "suitcases" },
  });
  const key = boxRecommendationKey(productId);
  if (!suitcase) {
    await tx.storeSetting.deleteMany({ where: { key } });
    return;
  }
  if (!variants.some((v) => v.recommendedBoxVariantId !== undefined)) return;
  const colors = new Map<string, string | null>();
  for (const v of variants) {
    const color = recommendationColor(v.color);
    const target = v.recommendedBoxVariantId || null;
    if (colors.has(color) && colors.get(color) !== target)
      throw new BoxRecommendationError(
        "Choose the same box for all sizes of one colour.",
      );
    colors.set(color, target);
  }
  const rules = [...colors].flatMap(([color, variantId]) =>
    variantId ? [{ color, variantId }] : [],
  );
  const ids = [...new Set(rules.map((r) => r.variantId))];
  if (ids.length) {
    const count = await tx.productVariant.count({
      where: {
        id: { in: ids },
        product: {
          id: { not: productId },
          active: true,
          OR: [
            { category: { slug: "hand-luggage" } },
            { categories: { some: { slug: "hand-luggage" } } },
          ],
        },
      },
    });
    if (count !== ids.length)
      throw new BoxRecommendationError(
        "Choose an available box from Hand luggage.",
      );
  }
  if (!rules.length) {
    await tx.storeSetting.deleteMany({ where: { key } });
    return;
  }
  await tx.storeSetting.upsert({
    where: { key },
    create: { key, value: rules },
    update: { value: rules },
  });
}

export async function getRecommendedBoxes(product: {
  id: string;
  category: { slug: string };
  categories?: { slug: string }[];
}) {
  if (!hasCategory(product, "suitcases")) return [];
  const row = await db.storeSetting.findUnique({
    where: { key: boxRecommendationKey(product.id) },
  });
  const rules = readBoxRules(row?.value);
  if (!rules.length) return [];
  const targets = await db.productVariant.findMany({
    where: {
      id: { in: rules.map((r) => r.variantId) },
      product: {
        active: true,
        id: { not: product.id },
        OR: [
          { category: { slug: "hand-luggage" } },
          { categories: { some: { slug: "hand-luggage" } } },
        ],
      },
    },
    include: { product: { include: productInclude } },
  });
  return rules.flatMap((rule) => {
    const target = targets.find((v) => v.id === rule.variantId);
    return target ? [{ ...rule, product: target.product }] : [];
  });
}
