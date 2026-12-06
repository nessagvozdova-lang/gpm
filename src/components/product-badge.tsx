"use client";
import { useTranslate } from "./localization";
import {
  productBadgeLabels,
  type ProductBadgeValue,
} from "@/lib/product-badges";
export function ProductBadge({ badge }: { badge?: ProductBadgeValue | null }) {
  const tr = useTranslate();
  if (!badge || !productBadgeLabels[badge]) return null;
  return (
    <span className="product-badge" data-badge={badge}>
      {tr(productBadgeLabels[badge])}
    </span>
  );
}
