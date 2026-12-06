import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
const db = new PrismaClient();
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
class Client {
  jar = new Map<string, string>();
  async req(path: string, body?: unknown, method = body ? "POST" : "GET") {
    const r = await fetch(`${base}/api/store/${path}`, {
      method,
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join(";"),
        origin: base,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    for (const c of r.headers.getSetCookie()) {
      const [k, ...v] = c.split(";")[0].split("=");
      this.jar.set(k, v.join("="));
    }
    return { status: r.status, data: await r.json() };
  }
}
test("Supabase protected pages, anonymous API access and public auth configuration", async () => {
  for (const path of [
    "/account",
    "/account/orders",
    "/account/addresses",
    "/account/profile",
    "/account/privacy",
    "/account/orders?page=2",
    "/wishlist",
    "/admin",
  ]) {
    const r = await fetch(base + path, { redirect: "manual" });
    assert.equal(r.status, 307, path);
    const location = new URL(r.headers.get("location") || "", base);
    assert.equal(location.pathname, "/login");
    assert.equal(location.searchParams.get("next"), path);
  }
  const guest = new Client();
  assert.equal((await guest.req("auth/me")).data, null);
  for (const path of ["account", "wishlist", "admin/overview"])
    assert.equal((await guest.req(path)).status, 401, path);
  assert.equal(
    (await guest.req("auth/reset", { password: "a long enough password" }))
      .status,
    401,
  );
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ) {
    const headers = {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    };
    const settings = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`,
      { headers },
    );
    assert.equal(settings.status, 200);
    const profile = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/gpm_profiles?select=user_id,role`,
      { headers },
    );
    assert.ok(
      [401, 403].includes(profile.status),
      `Anonymous profiles returned ${profile.status}`,
    );
  }
  const forged = await fetch(base + "/admin", {
    redirect: "manual",
    headers: { cookie: "sb-rzoeuhwigyuqtqkyvxku-auth-token=forged" },
  });
  assert.equal(forged.status, 307);
  const badLogin = await guest.req("auth/login", {
    email: `invalid-${randomUUID()}@example.test`,
    password: "invalid-password",
  });
  assert.equal(badLogin.status, 401);
});
test("catalog, guest cart persistence, authoritative checkout, idempotency, stock and order isolation", async () => {
  const buyer = new Client(),
    stranger = new Client();
  const email = `journey-${randomUUID()}@example.test`;
  let orderId = "";
  try {
    let r = await buyer.req("products");
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 12);
    const p =
      r.data.products.find((p: any) => p.slug === "the-milano-tote") ||
      r.data.products[0];
    const v = p.variants[0];
    const stock = v.inventory.quantity;
    r = await buyer.req("products?category=suitcases&sort=price-low");
    assert.equal(r.data.total, 2);
    assert.ok(r.data.products[0].price <= r.data.products[1].price);
    assert.equal((await buyer.req("products?q=Milano")).data.total, 1);
    r = await buyer.req("cart", { variantId: v.id, quantity: 2 });
    assert.equal(r.status, 200);
    assert.equal(r.data.items[0].quantity, 2);
    assert.equal((await buyer.req("cart")).data.items[0].quantity, 2);
    assert.equal((await stranger.req("cart")).data.items.length, 0);
    assert.equal(
      (await buyer.req("cart", { variantId: v.id, quantity: 999 }, "PATCH"))
        .status,
      400,
    );
    assert.equal(
      (await buyer.req("coupon", { code: "DOESNOTEXIST" })).status,
      400,
    );
    assert.equal(
      (await buyer.req("coupon", { code: "FIRSTJOURNEY" })).data.percent,
      10,
    );
    const checkout = {
      email,
      address: {
        name: "Journey Test",
        line1: "Test Street 42",
        city: "Chisinau",
        postalCode: "MD-2001",
        country: "MD",
        phone: "+37360000123",
      },
      delivery: "standard",
      payment: "cod",
      currency: "EUR",
      coupon: "FIRSTJOURNEY",
      idempotencyKey: randomUUID(),
      total: 1,
    };
    r = await buyer.req("checkout", checkout);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    orderId = r.data.order.id;
    assert.equal(r.data.order.total, Math.round(p.price * 2 * 0.9));
    assert.equal(
      (await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
        .quantity,
      stock - 2,
    );
    const duplicate = await buyer.req("checkout", checkout);
    assert.equal(duplicate.status, 200);
    assert.equal(duplicate.data.order.id, orderId);
    assert.equal(
      (await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
        .quantity,
      stock - 2,
    );
    assert.equal((await buyer.req("cart")).data.items.length, 0);
    assert.equal((await stranger.req(`orders/${orderId}`)).status, 404);
    assert.equal((await buyer.req(`orders/${orderId}`)).status, 200);
    assert.equal(
      (
        await buyer.req("contact", {
          name: "Journey Test",
          email,
          phone: "+373 69123456",
          message: "This is a functional integration test.",
        })
      ).status,
      201,
    );
    assert.ok(await db.contactMessage.findFirst({ where: { email } }));
    assert.equal(
      (await buyer.req("newsletter", { email, consent: true })).status,
      200,
    );
    assert.ok(await db.newsletter.findUnique({ where: { email } }));
    assert.equal(
      (await buyer.req(`orders/${orderId}`, {}, "DELETE")).status,
      200,
    );
    assert.equal(
      (await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
        .quantity,
      stock,
    );
    assert.equal(
      (await buyer.req(`orders/${orderId}`, {}, "DELETE")).status,
      400,
    );
    assert.equal(
      (await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
        .quantity,
      stock,
    );
    const csrf = await fetch(`${base}/api/store/cart`, {
      method: "POST",
      headers: {
        origin: "https://untrusted.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({ variantId: v.id, quantity: 1 }),
    });
    assert.equal(csrf.status, 403);
  } finally {
    if (orderId) {
      const order = await db.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (order && order.status === "PLACED") {
        for (const i of order.items)
          await db.inventory.update({
            where: { variantId: i.variantId },
            data: { quantity: { increment: i.quantity } },
          });
        if (order.coupon)
          await db.discount.update({
            where: { code: order.coupon },
            data: { uses: { decrement: 1 } },
          });
      }
      await db.order.deleteMany({ where: { id: orderId } });
    }
    await db.contactMessage.deleteMany({ where: { email } });
    await db.newsletter.deleteMany({ where: { email } });
    await db.rateLimit.deleteMany({ where: { key: { contains: email } } });
    for (const c of [buyer, stranger]) {
      const id = c.jar.get("gpm_cart");
      if (id) await db.cart.deleteMany({ where: { id } });
    }
    await db.$disconnect();
  }
});
