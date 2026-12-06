import {
  test as base,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import path from "node:path";
import { calculateTotals } from "../src/lib/pricing";
export const db = new PrismaClient({
  datasources: {
    db: { url: `file:${path.join(process.cwd(), ".qa/store.db")}` },
  },
});
export const services = "http://127.0.0.1:3911";
export async function control(data: Record<string, unknown>) {
  const r = await fetch(`${services}/__qa/state`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  return r.json();
}
export async function login(
  request: APIRequestContext,
  email = "customer@example.test",
) {
  await db.rateLimit.deleteMany({ where: { key: `login:${email}` } });
  const r = await request.post("/api/store/auth/login", {
    data: { email, password: "Qa-password-2026!" },
    headers: { origin: "http://127.0.0.1:3100" },
  });
  expect(r.status(), await r.text()).toBe(200);
  return r.json();
}
export const address = {
  name: "QA Customer",
  line1: "Test Street 42",
  city: "Chisinau",
  postalCode: "MD-2001",
  country: "MD",
  phone: "+37360000123",
};
export async function product(
  request: APIRequestContext,
  slug = "the-milano-tote",
) {
  return (await (await request.get(`/api/store/products/${slug}`)).json())
    .product;
}
export async function add(
  request: APIRequestContext,
  variantId: string,
  quantity = 1,
) {
  return request.post("/api/store/cart", {
    data: { variantId, quantity },
    headers: { origin: "http://127.0.0.1:3100" },
  });
}
export async function checkout(
  request: APIRequestContext,
  extra: Record<string, unknown> = {},
) {
  const cart = await (await request.get("/api/store/cart")).json();
  const discount = extra.coupon
    ? await (
        await request.post("/api/store/coupon", {
          data: {
            code: extra.coupon,
            email: extra.email || "buyer@example.test",
          },
        })
      ).json()
    : null;
  const expected = calculateTotals(
    (cart.items || []).map((i: any) => ({
      price: i.variant.product.price,
      quantity: i.quantity,
    })),
    String(extra.delivery || "standard"),
    discount?.percent || 0,
  ).total;
  return request.post("/api/store/checkout", {
    data: {
      email: "buyer@example.test",
      address,
      delivery: "standard",
      payment: "cod",
      currency: "MDL",
      idempotencyKey: crypto.randomUUID(),
      termsAccepted: true,
      expectedTotal: expected,
      ...extra,
    },
    headers: { origin: "http://127.0.0.1:3100" },
  });
}
export async function dismissCookies(page: Page) {
  const b = page.getByRole("button", { name: "Reject optional", exact: true });
  if (await b.isVisible()) await b.click();
}
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route("**/*", async (route) => {
      const u = new URL(route.request().url());
      if (!["127.0.0.1", "localhost"].includes(u.hostname)) {
        if (u.hostname === "res.cloudinary.com")
          return route.fulfill({
            path: path.join(process.cwd(), "public/images/handbag-gpm.jpg"),
            contentType: "image/jpeg",
          });
        return route.abort("blockedbyclient");
      }
      return route.continue();
    });
    await use(page);
  },
});
export { expect };
