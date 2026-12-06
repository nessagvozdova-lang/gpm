import { z } from "zod";
import { productBadges } from "./product-badges";
export const productPromotionFields = z.object({
  badge: z.enum(productBadges).nullable().optional(),
  price: z.number().int().min(1).max(10000000),
  comparePrice: z.number().int().positive().max(10000000).nullable().optional(),
});
export function validateProductPromotion(
  value: z.infer<typeof productPromotionFields>,
  ctx: z.RefinementCtx,
) {
  if (value.badge === "sale" && !value.comparePrice) {
    ctx.addIssue({
      code: "custom",
      path: ["comparePrice"],
      message: "Enter the old price for a discount.",
    });
  } else if (value.comparePrice != null && value.comparePrice <= value.price) {
    ctx.addIssue({
      code: "custom",
      path: ["comparePrice"],
      message: "The old price must be higher than the new price.",
    });
  }
}
export const productPromotionSchema = productPromotionFields.superRefine(
  validateProductPromotion,
);
