type CatalogProduct = {
  images: { url: string }[];
  variants: { color: string; hex: string; imageUrl?: string | null }[];
};

function hasBlackCover(product: CatalogProduct) {
  const cover = product.images[0]?.url;
  const variant =
    product.variants.find((item) => item.imageUrl && item.imageUrl === cover) ||
    product.variants[0];
  if (!variant) return false;
  const color = variant.color
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  if (/черн|black|negr/.test(color)) return true;
  // A named colour takes precedence over the editor's default black swatch.
  if (color.trim()) return false;
  return (
    /^#[0-9a-f]{6}$/i.test(variant.hex) &&
    Math.max(
      ...[1, 3, 5].map((start) =>
        parseInt(variant.hex.slice(start, start + 2), 16),
      ),
    ) < 80
  );
}

/** Spread black and colourful covers evenly, keeping each group's existing order. */
export function arrangeCatalog<T extends CatalogProduct>(products: T[]): T[] {
  const colorful: T[] = [];
  const black: T[] = [];
  for (const product of products)
    (hasBlackCover(product) ? black : colorful).push(product);

  return [colorful, black]
    .flatMap((group) =>
      group.map((product, index) => ({
        product,
        position: (index + 0.5) / group.length,
      })),
    )
    .sort((a, b) => a.position - b.position)
    .map((item) => item.product);
}
