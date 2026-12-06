import lighthouse from "lighthouse";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { env } from "./environment.mjs";
const require = createRequire(import.meta.url),
  { launch } = createRequire(require.resolve("lighthouse"))("chrome-launcher");
const chrome = await launch({
  chromePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  chromeFlags: [
    "--headless",
    "--use-mock-keychain",
    "--password-store=basic",
    "--no-sandbox",
  ],
});
const summaries = [];
try {
  for (const [path, formFactor] of [
    ["/", "desktop"],
    ["/shop", "mobile"],
  ]) {
    const result = await lighthouse(env.APP_URL + path, {
      port: chrome.port,
      output: "json",
      onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
      formFactor,
      screenEmulation:
        formFactor === "desktop"
          ? {
              mobile: false,
              width: 1440,
              height: 900,
              deviceScaleFactor: 1,
              disabled: false,
            }
          : {
              mobile: true,
              width: 375,
              height: 900,
              deviceScaleFactor: 1,
              disabled: false,
            },
      throttlingMethod: "simulate",
    });
    const report = result.lhr;
    await writeFile(`qa/evidence/lighthouse-${formFactor}.json`, result.report);
    summaries.push({
      path,
      formFactor,
      scores: Object.fromEntries(
        Object.entries(report.categories).map(([k, v]) => [k, v.score]),
      ),
      metrics: Object.fromEntries(
        [
          "first-contentful-paint",
          "largest-contentful-paint",
          "total-blocking-time",
          "cumulative-layout-shift",
          "speed-index",
        ].map((k) => [k, report.audits[k]?.displayValue]),
      ),
      opportunities: Object.entries(report.audits)
        .filter(
          ([k, v]) => v.details?.type === "opportunity" && v.numericValue > 200,
        )
        .map(([k, v]) => ({ id: k, title: v.title, savingMs: v.numericValue })),
    });
  }
} finally {
  await chrome.kill();
}
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
const marker = `qa-perf-${Date.now()}`;
try {
  const category = await db.category.findFirstOrThrow();
  await db.product.createMany({
    data: Array.from({ length: 1000 }, (_, i) => ({
      id: `${marker}-${i}`,
      slug: `${marker}-${i}`,
      name: `QA Performance Bag ${i}`,
      description: "Synthetic performance benchmark product.",
      price: 10000 + i,
      material: "Canvas",
      dimensions: "20 cm",
      categoryId: category.id,
      active: true,
    })),
  });
  const rows = [];
  for (let i = 0; i < 30; i++) {
    const start = performance.now();
    const r = await fetch(
      `${env.APP_URL}/api/store/products?q=Performance&sort=price-low&page=${(i % 2) + 1}`,
    );
    await r.arrayBuffer();
    if (r.status !== 200) throw new Error(`Benchmark returned ${r.status}`);
    rows.push(performance.now() - start);
  }
  rows.sort((a, b) => a - b);
  summaries.push({
    benchmark: "Catalog search/sort with 1,000 additional synthetic products",
    requests: rows.length,
    p50ms: rows[14],
    p95ms: rows[28],
    maxMs: rows.at(-1),
  });
} finally {
  await db.product.deleteMany({ where: { id: { startsWith: marker } } });
  await db.$disconnect();
}
await writeFile(
  "qa/evidence/performance-summary.json",
  JSON.stringify(summaries, null, 2),
);
console.log(JSON.stringify(summaries, null, 2));
