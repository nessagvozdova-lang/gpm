import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
if (process.env.NODE_ENV === "production")
  throw new Error("Demo asset refresh is development-only");
const sources: Record<string, string> = {
  "womens-bags": "handbag",
  "mens-bags": "backpack",
  suitcases: "luggage",
  "travel-bags": "weekender",
  backpacks: "backpack",
  accessories: "accessory",
};
async function main() {
  for (const category of await db.category.findMany()) {
    await db.category.update({
      where: { id: category.id },
      data: { image: `/images/${sources[category.slug] || "handbag"}-gpm.jpg` },
    });
  }
  // Mark old, unphotographed demo variants unavailable before renaming stocked colours.
  for (const variant of await db.productVariant.findMany({
    where: { sku: { endsWith: "-02" } },
  })) {
    await db.productVariant.update({
      where: { id: variant.id },
      data: { color: "Unreleased", hex: "#9a9a9a" },
    });
    await db.inventory.updateMany({
      where: { variantId: variant.id },
      data: { quantity: 0 },
    });
  }
  for (const product of await db.product.findMany({
    include: { images: true, variants: true, category: true },
  })) {
    const image = ["the-riviera-crossbody", "the-city-shoulder"].includes(
      product.slug,
    )
      ? "tote"
      : sources[product.category.slug] || "handbag";
    for (const photo of product.images)
      await db.productImage.update({
        where: { id: photo.id },
        data: { url: `/images/${image}-gpm.jpg` },
      });
    const primary = product.variants.find((v) => v.sku.endsWith("-01"));
    if (primary && product.slug === "the-city-shoulder")
      await db.productVariant.update({
        where: { id: primary.id },
        data: { color: "Burgundy", hex: "#800020" },
      });
    if (primary && product.slug === "the-commuter")
      await db.productVariant.update({
        where: { id: primary.id },
        data: { color: "Graphite", hex: "#33383b" },
      });
  }
  console.log(
    "Demo photographs aligned with stocked colours. Unphotographed alternate colours are unavailable.",
  );
}
main().finally(() => db.$disconnect());
