import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.APP_URL || "http://localhost:3000";
  const products = await db.product.findMany({
    where: { active: true },
    select: { slug: true },
  });
  return [
    ...[
      "",
      "/shop",
      "/about",
      "/contact",
      "/shipping",
      "/faq",
      "/privacy-policy",
      "/terms-and-conditions",
      "/cookie-policy",
      "/returns-and-refunds",
    ].map((p) => ({
      url: base + (p || "/"),
      priority: p ? 0.6 : 1,
    })),
    ...products.map((p) => ({
      url: `${base}/product/${p.slug}`,
      priority: 0.8,
    })),
  ];
}
