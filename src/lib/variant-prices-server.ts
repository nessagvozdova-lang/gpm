import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { variantPricesKey } from "./variant-prices";

type Client = Pick<Prisma.TransactionClient, "storeSetting">;
type PriceProduct = {
  id: string;
  price: number;
  variants: { id: string; price?: number | null }[];
};
export async function withVariantPrices<T extends PriceProduct>(
  products: T[],
  client: Client = db,
): Promise<T[]> {
  if (!products.length) return products;
  const rows = await client.storeSetting.findMany({
    where: { key: { in: products.map((p) => variantPricesKey(p.id)) } },
  });
  const settings = new Map(
    rows.map((r) => [r.key, r.value as Record<string, number>]),
  );
  return products.map((p) => {
    const values = settings.get(variantPricesKey(p.id));
    return {
      ...p,
      variants: p.variants.map((v) => {
        const value = values?.[v.id];
        return {
          ...v,
          price:
            typeof value === "number" &&
            Number.isInteger(value) &&
            value > 0 &&
            value <= 10000000
              ? value
              : p.price,
        };
      }),
    };
  });
}
export async function priceCart<
  T extends {
    items: {
      variantId: string;
      variant: { product: { id: string; price: number } };
    }[];
  },
>(cart: T, client: Client = db): Promise<T> {
  const rows = cart.items.length
    ? await client.storeSetting.findMany({
        where: {
          key: {
            in: [
              ...new Set(
                cart.items.map((i) => variantPricesKey(i.variant.product.id)),
              ),
            ],
          },
        },
      })
    : [];
  const settings = new Map(
    rows.map((r) => [r.key, r.value as Record<string, number>]),
  );
  return {
    ...cart,
    items: cart.items.map((item) => {
      const value = settings.get(variantPricesKey(item.variant.product.id))?.[
        item.variantId
      ];
      const price =
        typeof value === "number" &&
        Number.isInteger(value) &&
        value > 0 &&
        value <= 10000000
          ? value
          : item.variant.product.price;
      return {
        ...item,
        variant: {
          ...item.variant,
          product: { ...item.variant.product, price },
        },
      };
    }),
  };
}
