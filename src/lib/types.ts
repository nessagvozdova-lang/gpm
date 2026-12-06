import type { ProductBadgeValue } from "./product-badges";
import type { ProductTranslations } from "./product-text";

export type User = { id: string; name: string; email: string; role: string };
export type Category = Pick<
  ProductTranslations,
  "nameRu" | "nameRo" | "nameEn"
> & {
  id: string;
  slug: string;
  name: string;
  image: string;
};
export type Variant = ProductTranslations & {
  id: string;
  color: string;
  hex: string;
  secondHex?: string | null;
  size: string;
  sku: string;
  price?: number | null;
  imageUrl?: string | null;
  gallery?: string[] | null;
  inventory: { quantity: number } | null;
};
export type Product = ProductTranslations & {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  comparePrice: number | null;
  badge?: ProductBadgeValue | null;
  material: string;
  dimensions: string;
  brand: string;
  categoryId: string;
  category: Category;
  categories?: Category[];
  featured: boolean;
  active: boolean;
  images: (ProductTranslations & {
    id: string;
    url: string;
    alt: string;
    position: number;
  })[];
  variants: Variant[];
  boxRecommendations?: import("./box-recommendations").BoxRule[];
  reviews: {
    id?: string;
    rating: number;
    body: string;
    createdAt: string;
    user: { name: string };
  }[];
};
export type Cart = {
  id: string;
  items: {
    id: string;
    quantity: number;
    variantId: string;
    variant: Variant & { product: Product };
  }[];
};
export type Order = {
  id: string;
  number: string;
  email: string;
  name: string;
  phone: string;
  address: Record<string, string>;
  status: string;
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  currency: string;
  delivery: string;
  createdAt: string;
  tracking: string | null;
  items: {
    id: string;
    variantId: string;
    name: string;
    image: string;
    price: number;
    quantity: number;
  }[];
  payment: {
    provider: string;
    status: string;
    reference: string | null;
  } | null;
};
