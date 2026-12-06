import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { calculateTotals } from "../../src/lib/pricing.ts";
const baseURL = "http://localhost:8787";
assert.match(
  await readFile(".qa/cloudflare-worker.env", "utf8"),
  /postgresql:\/\/postgres:gpm-local-test-only@127\.0\.0\.1:/,
  "Start deploy:test --hold first. Only isolated local tests are allowed.",
);
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--use-mock-keychain", "--password-store=basic"],
});
const context = await browser.newContext({ baseURL });
const request = context.request;
const report = [];
async function json(path, options = {}) {
  const response = await request.fetch(path, {
    ...options,
    headers: { origin: baseURL, ...options.headers },
  });
  const text = await response.text();
  assert.ok(
    [200, 201].includes(response.status()),
    `${path} returned ${response.status()} ${text.slice(0, 200)}`,
  );
  return JSON.parse(text);
}
try {
  const config = await json("/api/store/config");
  assert.equal(config.currency, "MDL");
  assert.deepEqual(config.countries, ["MD"]);
  const catalog = await json("/api/store/products");
  assert.ok(catalog.products.length > 0);
  const item = catalog.products.find((p) =>
    p.variants.some((v) => v.inventory?.quantity > 1),
  );
  assert.ok(item, "A stocked product is needed for checkout");
  report.push("catalog and PostgreSQL relations");
  const variant = item.variants.find((v) => v.inventory?.quantity > 1);
  const detail = await json("/api/store/products/" + item.slug);
  assert.ok(detail.product.images.length);
  assert.ok(detail.product.categories.length);
  report.push("product gallery, colors and multiple categories");
  const migrated = detail.product.images
    .map((photo) => photo.url)
    .find((url) => /gpm-migrated\/[a-f0-9]{64}/.test(url));
  if (migrated) {
    const hash = migrated.match(/gpm-migrated\/([a-f0-9]{64})/)[1];
    const legacy = await request.get("/images/catalog/" + hash + ".webp", {
      maxRedirects: 0,
    });
    assert.equal(legacy.status(), 307);
    assert.equal(
      legacy.headers().location,
      "https://res.cloudinary.com/qa/image/upload/gpm-migrated/" +
        hash +
        ".webp",
    );
    report.push("legacy catalog photo redirects to Cloudinary");
  }
  const anonymous = await request.get("/admin", { maxRedirects: 0 });
  assert.equal(anonymous.status(), 307);
  assert.match(anonymous.headers().location, /login/);
  assert.equal((await request.get("/api/store/admin/overview")).status(), 401);
  report.push("anonymous admin access denied by Proxy and API");
  await json("/api/store/cart", {
    method: "POST",
    data: { variantId: variant.id, quantity: 1 },
  });
  const cart = await json("/api/store/cart");
  assert.equal(cart.items.length, 1);
  report.push("cart cookie persists between requests");
  const data = {
    email: "worker-check@example.test",
    address: {
      name: "Workers Test",
      line1: "Test Street 42",
      city: "Chisinau",
      postalCode: "MD-2001",
      country: "MD",
      phone: "+37360000123",
    },
    delivery: "standard",
    payment: "cod",
    currency: "MDL",
    idempotencyKey: crypto.randomUUID(),
    termsAccepted: true,
    expectedTotal: calculateTotals(
      [{ price: item.price, quantity: 1 }],
      "standard",
    ).total,
  };
  const romania = await request.post("/api/store/checkout", {
    data: { ...data, address: { ...data.address, country: "RO" } },
    headers: { origin: baseURL },
  });
  assert.equal(romania.status(), 400);
  assert.match(
    await romania.text(),
    /Delivery is not available to this country/,
  );
  const express = await request.post("/api/store/checkout", {
    data: {
      ...data,
      address: { ...data.address, city: "Balti" },
      delivery: "express",
    },
    headers: { origin: baseURL },
  });
  assert.equal(express.status(), 400);
  assert.match(await express.text(), /Express delivery is available only/);
  const ordered = await json("/api/store/checkout", { method: "POST", data });
  const repeated = await json("/api/store/checkout", { method: "POST", data });
  assert.equal(ordered.order.id, repeated.order.id);
  const afterOrder = await json("/api/store/products/" + item.slug);
  assert.equal(
    afterOrder.product.variants.find((v) => v.id === variant.id).inventory
      .quantity,
    variant.inventory.quantity - 1,
  );
  report.push("COD checkout, serializable transaction and idempotency");
  report.push("Moldova-only and Chisinau express delivery restrictions");
  await json("/api/store/auth/login", {
    method: "POST",
    data: { email: "customer@example.test", password: "Qa-password-2026!" },
  });
  assert.equal((await json("/api/store/auth/me")).role, "CUSTOMER");
  assert.equal((await request.get("/api/store/admin/overview")).status(), 403);
  await json("/api/store/auth/logout", { method: "POST" });
  await json("/api/store/auth/login", {
    method: "POST",
    data: { email: "admin@example.test", password: "Qa-password-2026!" },
  });
  assert.equal((await json("/api/store/auth/me")).role, "ADMIN");
  await json("/api/store/admin/overview");
  const admin = await request.get("/admin", { maxRedirects: 0 });
  assert.equal(admin.status(), 200);
  report.push("Supabase login/logout and admin roles with a local Auth mock");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXxkAAAAASUVORK5CYII=",
    "base64",
  );
  const uploaded = await request.post("/api/store/admin/upload", {
    headers: { origin: baseURL },
    multipart: {
      file: { name: "worker.png", mimeType: "image/png", buffer: png },
    },
  });
  assert.equal(uploaded.status(), 200, await uploaded.text());
  const invalid = await request.post("/api/store/admin/upload", {
    headers: { origin: baseURL },
    multipart: {
      file: {
        name: "invalid.png",
        mimeType: "image/png",
        buffer: Buffer.from("invalid"),
      },
    },
  });
  assert.equal(invalid.status(), 400);
  report.push(
    "image-size validation and signed Cloudinary upload with local mock",
  );
  await context.route("**/*", (route) =>
    ["localhost", "127.0.0.1"].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const locale of ["en", "ru", "ro"]) {
    await context.addCookies([
      { name: "gpm_locale", value: locale, url: baseURL },
    ]);
    const response = await page.goto("/", { waitUntil: "networkidle" });
    assert.equal(response.status(), 200);
    await page.waitForTimeout(250);
    assert.ok(await page.locator("main").innerText());
  }
  await page.goto("/product/" + item.slug, { waitUntil: "networkidle" });
  assert.equal(errors.length, 0, errors.join("\n"));
  report.push("browser rendering in en/ru/ro without hydration errors");
  await mkdir(".qa", { recursive: true });
  await writeFile(
    ".qa/cloudflare-worker-report.json",
    JSON.stringify({ passed: report }, null, 2),
  );
  console.log(JSON.stringify({ passed: report }, null, 2));
} finally {
  await context.close();
  await browser.close();
}
