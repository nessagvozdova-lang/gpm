export const VARIANT_PRICES_PREFIX = "variant-prices:";
export const variantPricesKey = (id: string) => VARIANT_PRICES_PREFIX + id;
export function priceForVariant(
  product: { price: number },
  variant?: { price?: number | null },
) {
  return variant?.price ?? product.price;
}
export function hasPriceRange(product: {
  price: number;
  variants: { price?: number | null }[];
}) {
  return (
    new Set(product.variants.map((v) => priceForVariant(product, v))).size > 1
  );
}
