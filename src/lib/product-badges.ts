export const productBadges = ["new", "bestseller", "top", "sale"] as const;
export type ProductBadgeValue = (typeof productBadges)[number];
export const productBadgeLabels: Record<ProductBadgeValue, string> = {
  new: "New arrival",
  bestseller: "Bestseller",
  top: "Top seller",
  sale: "Discount",
};
