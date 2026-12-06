import { PrismaClient } from "@prisma/client";
import { LEGACY_CATALOG_RATE } from "../src/lib/store-config";
const db = new PrismaClient();
async function main() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEVELOPMENT_SEED !== "true"
  )
    throw new Error("Development seed is disabled in production");
  const cats = [
    ["womens-bags", "Women's bags", "handbag"],
    ["mens-bags", "Men’s bags", "backpack"],
    ["suitcases", "Suitcases", "luggage"],
    ["travel-bags", "Travel bags", "weekender"],
    ["backpacks", "Backpacks", "backpack"],
    ["hand-luggage", "Hand luggage", "luggage"],
    ["accessories", "Accessories", "tote"],
    ["sports-bags", "Sports bags", "weekender"],
  ];
  for (const [slug, name, image] of cats)
    await db.category.upsert({
      where: { slug },
      create: { slug, name, image: `/images/${image}-gpm.jpg` },
      update: {},
    });
  const products = [
    [
      "the-milano-tote",
      "The Milano Tote",
      "womens-bags",
      18900,
      "handbag",
      "Full-grain leather",
      "32 × 24 × 14 cm",
      "Cognac",
      "#9e6139",
      "Everyday",
      true,
    ],
    [
      "the-riviera-crossbody",
      "The Riviera Crossbody",
      "womens-bags",
      12900,
      "tote",
      "Pebbled leather",
      "24 × 18 × 8 cm",
      "Burgundy",
      "#800020",
      "Compact",
      true,
    ],
    [
      "the-transit-backpack",
      "The Transit Backpack",
      "backpacks",
      14900,
      "backpack",
      "Recycled technical canvas",
      "30 × 44 × 15 cm",
      "Graphite",
      "#33383b",
      "18 L",
      true,
    ],
    [
      "the-voyager-cabin",
      "The Voyager Cabin",
      "suitcases",
      24900,
      "luggage",
      "Polycarbonate",
      "55 × 38 × 23 cm",
      "Sand",
      "#c6b9a0",
      "Cabin",
      true,
    ],
    [
      "the-weekend-holdall",
      "The Weekend Holdall",
      "travel-bags",
      21900,
      "weekender",
      "Full-grain leather",
      "50 × 30 × 24 cm",
      "Espresso",
      "#4c3428",
      "40 L",
      true,
    ],
    [
      "the-city-shoulder",
      "The City Shoulder",
      "womens-bags",
      15900,
      "tote",
      "Pebbled leather",
      "28 × 20 × 10 cm",
      "Burgundy",
      "#800020",
      "Everyday",
      true,
    ],
    [
      "the-commuter",
      "The Commuter",
      "mens-bags",
      17900,
      "backpack",
      "Water-resistant canvas",
      "32 × 42 × 13 cm",
      "Graphite",
      "#33383b",
      "16 L",
      false,
    ],
    [
      "the-voyager-check-in",
      "The Voyager Check-in",
      "suitcases",
      32900,
      "luggage",
      "Polycarbonate",
      "76 × 50 × 30 cm",
      "Sand",
      "#c6b9a0",
      "Large",
      false,
    ],
    [
      "the-passport-companion",
      "The Passport Companion",
      "accessories",
      4900,
      "accessory",
      "Full-grain leather",
      "11 × 15 × 2 cm",
      "Burgundy",
      "#800020",
      "One size",
      false,
    ],
    [
      "the-soft-satchel",
      "The Soft Satchel",
      "womens-bags",
      16900,
      "handbag",
      "Full-grain leather",
      "30 × 22 × 12 cm",
      "Cognac",
      "#9e6139",
      "Everyday",
      false,
    ],
    [
      "the-daypack",
      "The Daypack",
      "backpacks",
      9900,
      "backpack",
      "Recycled canvas",
      "28 × 38 × 12 cm",
      "Graphite",
      "#33383b",
      "12 L",
      false,
    ],
    [
      "the-overnight",
      "The Overnight",
      "travel-bags",
      15900,
      "weekender",
      "Canvas and leather",
      "45 × 28 × 20 cm",
      "Espresso",
      "#4c3428",
      "30 L",
      false,
    ],
  ] as const;
  for (const [
    slug,
    name,
    categorySlug,
    price,
    image,
    material,
    dimensions,
    color,
    hex,
    size,
    featured,
  ] of products) {
    const category = await db.category.findUniqueOrThrow({
      where: { slug: categorySlug },
    });
    await db.product.upsert({
      where: { slug },
      update: {},
      create: {
        slug,
        name,
        categoryId: category.id,
        categories: { connect: { id: category.id } },
        price: Math.round(price * LEGACY_CATALOG_RATE),
        comparePrice:
          slug === "the-riviera-crossbody"
            ? Math.round(15900 * LEGACY_CATALOG_RATE)
            : null,
        description: `${name} is made for the journeys that make up your everyday. A considered silhouette, thoughtfully arranged interior and enduring ${material.toLowerCase()} bring ease to every departure. Finished with understated hardware and room for what matters.`,
        material,
        dimensions,
        featured,
        images: {
          create: [
            {
              url: `/images/${image}-gpm.jpg`,
              alt: `${name} in ${color}`,
              position: 0,
            },
          ],
        },
        variants: {
          create: [
            {
              color,
              hex,
              size,
              sku: `GPM-${slug.toUpperCase()}-01`,
              inventory: { create: { quantity: 24 } },
            },
          ],
        },
      },
    });
  }
  await db.discount.upsert({
    where: { code: "GPM21" },
    update: {},
    create: {
      code: "GPM21",
      percent: 5,
      minimum: 0,
      maxUses: 2147483647,
    },
  });
  await db.discount.updateMany({
    where: { code: "FIRSTJOURNEY" },
    data: { active: false },
  });
  await db.banner.upsert({
    where: { id: "home" },
    update: {},
    create: {
      id: "home",
      title: "A little further. A little lighter.",
      text: "Meet the pieces made for your next chapter.",
      href: "/shop?category=travel-bags",
    },
  });
  await db.storeSetting.upsert({
    where: { key: "legal" },
    update: {},
    create: {
      key: "legal",
      value: { approved: false, privacy: "", terms: "", cookies: "" },
    },
  });
  console.log(
    "Development catalog seeded. No real orders or customer reviews were fabricated.",
  );
}
main().finally(() => db.$disconnect());
