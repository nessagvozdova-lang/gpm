import {
  productPromotionFields,
  validateProductPromotion,
} from "./product-promotion";
import { z } from "zod";
export const email = z
  .email()
  .max(254)
  .transform((s) => s.toLowerCase().trim());
export const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128);
export const addressSchema = z.object({
  name: z.string().trim().min(2).max(120),
  line1: z.string().trim().min(4).max(250),
  city: z.string().trim().min(2).max(120),
  postalCode: z.string().trim().min(3).max(20),
  country: z.enum(["MD", "RO"]),
  phone: z.string().regex(/^[+\d\s().-]{7,25}$/, "Enter a valid phone number"),
});
export const checkoutSchema = z.object({
  email,
  address: addressSchema,
  delivery: z.enum(["standard", "express"]),
  payment: z.enum(["cod", "card"]),
  currency: z.literal("MDL"),
  coupon: z.string().max(40).optional(),
  idempotencyKey: z.string().uuid(),
  termsAccepted: z.literal(true),
  expectedTotal: z.number().int().min(0),
});
export const productSchema = z.object({
  name: z.string().trim().min(2).max(150),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(150),
  description: z.string().min(20).max(5000),
  ...productPromotionFields.shape,
  material: z.string().min(2).max(120),
  dimensions: z.string().min(2).max(120),
  categoryId: z.string().min(1),
  categoryIds: z.array(z.string().min(1)).min(1).max(40).optional(),
  featured: z.boolean().default(false),
  active: z.boolean().default(true),
  image: z
    .string()
    .refine(
      (s) =>
        /^\/images\/[a-zA-Z0-9_./-]+$/.test(s) ||
        /^https:\/\/(res\.cloudinary\.com|images\.unsplash\.com)\//.test(s),
      "Use a local image, Cloudinary URL or Unsplash URL",
    ),
  alt: z.string().trim().min(3).max(300).optional(),
  color: z.string().min(1).max(40),
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  size: z.string().min(1).max(50),
  stock: z.number().int().min(0).max(100000),
});

export const catalogQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(100).default(1),
    min: z.coerce.number().int().min(0).max(10000000).optional(),
    max: z.coerce.number().int().min(0).max(10000000).optional(),
    sort: z
      .enum(["recommended", "newest", "price-low", "price-high", "popular"])
      .default("recommended"),
  })
  .refine(
    (data) =>
      data.min === undefined || data.max === undefined || data.min <= data.max,
    { message: "Minimum price cannot exceed maximum price" },
  );

export const productTranslationSchema = z.object({
  name: z.string().trim().max(150),
  description: z.string().trim().max(5000),
});

function localizedFields<const F extends "alt" | "color" | "size">(
  field: F,
  max: number,
) {
  const rule = z.string().trim().max(max).nullable().optional();
  return {
    [`${field}Ru`]: rule,
    [`${field}Ro`]: rule,
    [`${field}En`]: rule,
  } as Record<`${F}${"Ru" | "Ro" | "En"}`, typeof rule>;
}

const editorTranslationSchema = productTranslationSchema.extend({
  material: z.string().trim().max(120).optional(),
  dimensions: z.string().trim().max(120).optional(),
});

export const catalogEditorSchema = productSchema
  .omit({
    image: true,
    alt: true,
    color: true,
    hex: true,
    size: true,
    stock: true,
  })
  .extend({
    description: z.string().trim().max(5000),
    material: z.string().trim().max(120),
    dimensions: z.string().trim().max(120),
    translations: z
      .object({
        ru: editorTranslationSchema,
        ro: editorTranslationSchema,
        en: editorTranslationSchema,
      })
      .optional(),
    photos: z
      .array(
        z.object({
          url: productSchema.shape.image.max(2048),
          alt: z.string().trim().max(300),
          ...localizedFields("alt", 300),
        }),
      )
      .max(12),
    variants: z
      .array(
        z.object({
          id: z.string().min(1).optional(),
          ...localizedFields("color", 40),
          ...localizedFields("size", 50),
          color: z.string().trim().min(1).max(40),
          hex: productSchema.shape.hex,
          secondHex: productSchema.shape.hex.nullable().optional(),
          size: z.string().trim().min(1).max(50),
          imageUrl: productSchema.shape.image.max(2048).nullable(),
          gallery: z
            .array(productSchema.shape.image.max(2048))
            .max(12)
            .optional(),
          stock: productSchema.shape.stock,
          previousStock: productSchema.shape.stock.optional(),
          price: z.number().int().min(1).max(10000000).optional(),
          recommendedBoxVariantId: z
            .string()
            .min(1)
            .max(200)
            .nullable()
            .optional(),
        }),
      )
      .min(1)
      .max(40),
  })
  .superRefine(validateProductPromotion);

export const productSaveSchema = productSchema.superRefine(
  validateProductPromotion,
);
