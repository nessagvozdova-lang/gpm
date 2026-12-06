import {
  test,
  expect,
  db,
  login,
  product,
  add,
  checkout,
  control,
  services,
  address,
} from "../helpers";
import { createHmac } from "node:crypto";
const origin = { origin: "http://127.0.0.1:3100" };
async function signed(
  request: any,
  type: string,
  session: any,
  id = `evt_${crypto.randomUUID()}`,
) {
  const raw = JSON.stringify({ id, type, data: { object: session } }),
    t = Math.floor(Date.now() / 1000);
  return request.post("/api/store/payments/webhook", {
    data: raw,
    headers: {
      "content-type": "application/json",
      "stripe-signature": `t=${t},v1=${createHmac("sha256", "whsec_qa_local_only").update(`${t}.${raw}`).digest("hex")}`,
    },
  });
}
test("API-01 all public endpoints and missing resources return expected schemas", async ({
  request,
}) => {
  for (const path of ["config", "categories", "banners", "legal", "products"]) {
    const r = await request.get(`/api/store/${path}`);
    expect(r.status(), path).toBe(200);
    expect(r.headers()["cache-control"]).toContain("no-store");
  }
  for (const path of [
    "products/missing-product",
    "orders/missing-order",
    "not-an-endpoint",
  ])
    expect((await request.get(`/api/store/${path}`)).status(), path).toBe(404);
});
test("API-02 catalog search, every filter, combinations, sorting and pagination boundaries", async ({
  request,
}) => {
  const p = await product(request),
    v = p.variants[0];
  const cases = [
    ["q=Milano", (rows: any[]) => rows.every((x) => x.name.includes("Milano"))],
    ["q=NoSuchProduct999", (rows: any[]) => rows.length === 0],
    [
      "category=suitcases",
      (rows: any[]) => rows.every((x) => x.category.slug === "suitcases"),
    ],
    [
      "min=13000&max=20000",
      (rows: any[]) => rows.every((x) => x.price >= 13000 && x.price <= 20000),
    ],
    [
      `color=${encodeURIComponent(v.color)}`,
      (rows: any[]) =>
        rows.every((x) =>
          x.variants.some((v: any) => v.color === p.variants[0].color),
        ),
    ],
    [
      `size=${encodeURIComponent(v.size)}`,
      (rows: any[]) =>
        rows.every((x) => x.variants.some((x: any) => x.size === v.size)),
    ],
    [
      `material=${encodeURIComponent(p.material)}`,
      (rows: any[]) => rows.every((x) => x.material === p.material),
    ],
    [
      "brand=GPM&stock=1",
      (rows: any[]) =>
        rows.every(
          (x) =>
            x.brand === "GPM" &&
            x.variants.some((v: any) => v.inventory.quantity > 0),
        ),
    ],
    ["featured=1", (rows: any[]) => rows.every((x) => x.featured)],
    [
      `category=${p.category.slug}&brand=GPM&stock=1&material=${encodeURIComponent(p.material)}`,
      (rows: any[]) =>
        rows.every(
          (x) => x.category.id === p.categoryId && x.material === p.material,
        ),
    ],
  ] as const;
  for (const [q, check] of cases) {
    const r = await request.get(`/api/store/products?${q}`);
    expect(r.status(), q).toBe(200);
    expect(check((await r.json()).products), q).toBe(true);
  }
  for (const sort of ["price-low", "price-high"]) {
    const rows = (
      await (await request.get(`/api/store/products?sort=${sort}`)).json()
    ).products;
    expect(rows.map((x: any) => x.price)).toEqual(
      [...rows]
        .sort((a: any, b: any) =>
          sort === "price-low" ? a.price - b.price : b.price - a.price,
        )
        .map((x: any) => x.price),
    );
  }
  for (const q of [
    "page=-1",
    "page=0",
    "page=1.5",
    "page=101",
    "page=Infinity",
    "max=NaN",
    "min=500&max=100",
    "sort=unknown",
  ])
    expect((await request.get(`/api/store/products?${q}`)).status(), q).toBe(
      400,
    );
});
test("API-03 no guest or ordinary customer can invoke any administrator endpoint", async ({
  request,
  playwright,
}) => {
  const endpoints = [
    ["GET", "admin/overview"],
    ["POST", "admin/products"],
    ["PATCH", "admin/products/missing"],
    ["DELETE", "admin/products/missing"],
    ["POST", "admin/variants"],
    ["PATCH", "admin/inventory"],
    ["PATCH", "admin/orders/missing"],
    ["POST", "admin/discounts"],
    ["PATCH", "admin/discounts/missing"],
    ["POST", "admin/banners"],
    ["POST", "admin/categories"],
    ["PATCH", "admin/messages/missing"],
    ["PUT", "admin/legal"],
    ["POST", "admin/upload"],
  ];
  for (const [method, path] of endpoints)
    expect(
      (
        await request.fetch(`/api/store/${path}`, {
          method,
          data: {},
          headers: origin,
        })
      ).status(),
      path,
    ).toBe(401);
  await login(request);
  for (const [method, path] of endpoints)
    expect(
      (
        await request.fetch(`/api/store/${path}`, {
          method,
          data: {},
          headers: origin,
        })
      ).status(),
      path,
    ).toBe(403);
});
test("API-04 account/profile, addresses and wishlist persistence with object ownership", async ({
  request,
  playwright,
}) => {
  await login(request);
  const p = await product(request);
  expect(
    (
      await request.patch("/api/store/account", {
        data: { name: "QA Updated Customer" },
      })
    ).status(),
  ).toBe(200);
  expect((await (await request.get("/api/store/auth/me")).json()).name).toBe(
    "QA Updated Customer",
  );
  const r = await request.post("/api/store/addresses", { data: address });
  expect(r.status()).toBe(201);
  const a = await r.json();
  const other = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3100",
  });
  await login(other, "other@example.test");
  await other.delete(`/api/store/addresses/${a.id}`, { data: {} });
  expect(await db.address.findUnique({ where: { id: a.id } })).not.toBeNull();
  expect(
    (
      await request.post("/api/store/wishlist", { data: { productId: p.id } })
    ).status(),
  ).toBe(200);
  expect(
    (await (await request.get("/api/store/wishlist")).json()).some(
      (x: any) => x.product.id === p.id,
    ),
  ).toBe(true);
  expect(
    (await (await other.get("/api/store/wishlist")).json()).some(
      (x: any) => x.product.id === p.id,
    ),
  ).toBe(false);
  await request.post("/api/store/wishlist", { data: { productId: p.id } });
  await request.delete(`/api/store/addresses/${a.id}`, { data: {} });
  await other.dispose();
});
test("API-05 malformed bodies, unsafe inputs and unknown records do not create data", async ({
  request,
}) => {
  const before = await db.order.count();
  for (const data of [
    {},
    { email: "bad" },
    {
      email: "x@example.test",
      address: { ...address, phone: "abc" },
      delivery: "standard",
      payment: "cod",
      currency: "EUR",
      idempotencyKey: crypto.randomUUID(),
    },
  ])
    expect((await request.post("/api/store/checkout", { data })).status()).toBe(
      400,
    );
  expect(await db.order.count()).toBe(before);
  expect(
    (
      await request.post("/api/store/contact", {
        data: "{broken",
        headers: { "content-type": "application/json" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/store/newsletter", {
        data: { email: "x@example.test", consent: false },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/store/cart", {
        data: { variantId: "invalid", quantity: 1 },
      })
    ).status(),
  ).toBe(400);
  for (const q of [0, -1, 1.5, 21])
    expect(
      (
        await request.post("/api/store/cart", {
          data: { variantId: "missing", quantity: q },
        })
      ).status(),
    ).toBe(400);
});
test("API-06 contact and newsletter write once, validate and enforce rate limits", async ({
  request,
}) => {
  const email = `messages-${crypto.randomUUID()}@example.test`;
  for (let n = 0; n < 5; n++)
    expect(
      (
        await request.post("/api/store/contact", {
          data: {
            name: "QA Sender",
            email,
            subject: "QA request",
            message: "A synthetic test support message.",
          },
        })
      ).status(),
    ).toBe(201);
  expect(
    (
      await request.post("/api/store/contact", {
        data: {
          name: "QA Sender",
          email,
          subject: "QA request",
          message: "A synthetic test support message.",
        },
      })
    ).status(),
  ).toBe(429);
  expect(await db.contactMessage.count({ where: { email } })).toBe(5);
  expect(
    (
      await request.post("/api/store/contact", {
        data: {
          name: "QA Sender",
          email: "bot@example.test",
          subject: "QA request",
          message: "A synthetic test support message.",
          website: "spam",
        },
      })
    ).status(),
  ).toBe(400);
  for (let n = 0; n < 2; n++)
    expect(
      (
        await request.post("/api/store/newsletter", {
          data: { email, consent: true },
        })
      ).status(),
    ).toBe(200);
  expect(await db.newsletter.count({ where: { email } })).toBe(1);
});
test("API-07 discounts expiry, limits and minimums are server enforced", async ({
  request,
}) => {
  const p = await product(request);
  await add(request, p.variants[0].id);
  for (const extra of [
    { active: false },
    { expiresAt: new Date(0) },
    { uses: 1, maxUses: 1 },
    { minimum: 999999 },
  ]) {
    const d = await db.discount.create({
      data: { code: `QA_${crypto.randomUUID()}`, percent: 10, ...extra },
    });
    expect(
      (
        await request.post("/api/store/coupon", { data: { code: d.code } })
      ).status(),
    ).toBe(400);
  }
  expect(
    (
      await request.post("/api/store/coupon", {
        data: { code: "firstjourney" },
      })
    ).status(),
  ).toBe(200);
});
test("API-08 transaction rollback: one unavailable line leaves no order or partial stock deduction", async ({
  request,
}) => {
  const rows = (await (await request.get("/api/store/products")).json())
    .products;
  const a = rows[0].variants[0],
    b = rows[1].variants[0];
  await db.inventory.update({
    where: { variantId: a.id },
    data: { quantity: 10 },
  });
  await db.inventory.update({
    where: { variantId: b.id },
    data: { quantity: 10 },
  });
  await add(request, a.id);
  await add(request, b.id);
  await db.inventory.update({
    where: { variantId: b.id },
    data: { quantity: 0 },
  });
  const before = await db.order.count();
  expect((await checkout(request)).status()).toBe(400);
  expect(await db.order.count()).toBe(before);
  expect(
    (await db.inventory.findUniqueOrThrow({ where: { variantId: a.id } }))
      .quantity,
  ).toBe(10);
  await db.inventory.update({
    where: { variantId: b.id },
    data: { quantity: 24 },
  });
});
test("API-09 two customers cannot buy the last unit", async ({
  playwright,
}) => {
  const a = await playwright.request.newContext({
      baseURL: "http://127.0.0.1:3100",
    }),
    b = await playwright.request.newContext({
      baseURL: "http://127.0.0.1:3100",
    });
  const p = await product(a),
    v = p.variants[0];
  await db.inventory.update({
    where: { variantId: v.id },
    data: { quantity: 1 },
  });
  await add(a, v.id);
  await add(b, v.id);
  const results = await Promise.all([checkout(a), checkout(b)]);
  expect(results.map((r) => r.status()).sort()).toEqual([201, 400]);
  expect(
    (await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantity,
  ).toBe(0);
  await db.inventory.update({
    where: { variantId: v.id },
    data: { quantity: 24 },
  });
  await a.dispose();
  await b.dispose();
});
test("API-10 concurrent identical submissions create one order and deduct once", async ({
  request,
}) => {
  const p = await product(request),
    v = p.variants[0];
  await db.inventory.update({
    where: { variantId: v.id },
    data: { quantity: 24 },
  });
  await add(request, v.id);
  const key = crypto.randomUUID();
  const responses = await Promise.all([
    checkout(request, { idempotencyKey: key }),
    checkout(request, { idempotencyKey: key }),
  ]);
  expect(
    responses.map((r) => r.status()).every((x) => x === 200 || x === 201),
  ).toBe(true);
  const rows = await Promise.all(responses.map((r) => r.json()));
  expect(rows[0].order.id).toBe(rows[1].order.id);
  expect(
    (await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantity,
  ).toBe(23);
});
test("API-11 authenticated order, fulfillment, verified review and collected metrics", async ({
  request,
  playwright,
}) => {
  await db.rateLimit.deleteMany({where:{key:"reviews:qa-customer"}});
  await login(request);
  const p = await product(request);
  await add(request, p.variants[0].id);
  const r = await checkout(request, { email: "customer@example.test" });
  expect(r.status()).toBe(201);
  const o = (await r.json()).order;
  expect(o.userId).toBe("qa-customer");
  const admin = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3100",
  });
  await login(admin, "admin@example.test");
  for (const status of ["PROCESSING", "SHIPPED", "DELIVERED"]) {
    const response = await admin.patch(`/api/store/admin/orders/${o.id}`, {
      data: {
        status,
        ...(status === "SHIPPED" ? { tracking: "QA-TRACK-123" } : {}),
      },
    });
    expect(response.status(), await response.text()).toBe(200);
  }
  const saved = await db.order.findUniqueOrThrow({
    where: { id: o.id },
    include: { payment: true },
  });
  expect(saved.status).toBe("DELIVERED");
  expect(saved.payment?.status).toBe("PAID");
  expect(
    (await (await request.get("/api/store/account")).json()).orders.some(
      (x: any) => x.id === o.id && x.tracking === "QA-TRACK-123",
    ),
  ).toBe(true);
  const review = await request.post("/api/store/reviews", {
    data: {
      productId: p.id,
      rating: 5,
      body: "A verified synthetic product review.",
    },
  });
  expect(review.status()).toBe(200);
  const metrics = (await (await admin.get("/api/store/admin/overview")).json())
    .metrics;
  const paid = await db.order.aggregate({
    where: {
      currency: "MDL",
      payment: { status: "PAID" },
      status: { notIn: ["CANCELLED", "REFUNDED"] },
    },
    _sum: { total: true },
  });
  expect(
    metrics.revenue.find((r: any) => r.currency === "MDL")._sum.total,
  ).toBe(paid._sum.total);
  await admin.dispose();
});
test("API-12 admin product, variant, inventory, category, discount, banner, legal and support CRUD", async ({
  request,
}) => {
  await login(request, "admin@example.test");
  const category = await db.category.findFirstOrThrow();
  const slug = `qa-piece-${crypto.randomUUID()}`;
  const values = {
    name: "QA Product",
    slug,
    description:
      "An isolated QA product with a sufficiently detailed description.",
    price: 9999,
    comparePrice: 12999,
    material: "Canvas",
    dimensions: "20 × 30 cm",
    categoryId: category.id,
    featured: true,
    active: true,
    image: "/images/handbag-gpm.jpg",
    color: "Cognac",
    hex: "#9e6139",
    size: "One size",
    stock: 4,
  };
  let r = await request.post("/api/store/admin/products", { data: values });
  expect(r.status()).toBe(201);
  const p = await r.json();
  expect(
    (await (await request.get(`/api/store/products/${slug}`)).json()).product
      .price,
  ).toBe(9999);
  r = await request.patch(`/api/store/admin/products/${p.id}`, {
    data: { ...values, name: "QA Updated Piece", price: 10999 },
  });
  expect(r.status()).toBe(200);
  expect(
    (await db.product.findUniqueOrThrow({ where: { id: p.id } })).price,
  ).toBe(10999);
  r = await request.post("/api/store/admin/variants", {
    data: {
      productId: p.id,
      color: "Black",
      hex: "#222222",
      size: "Compact",
      quantity: 3,
    },
  });
  expect(r.status()).toBe(201);
  const variant = await r.json();
  expect(
    (
      await request.patch("/api/store/admin/inventory", {
        data: { variantId: variant.id, quantity: 8 },
      })
    ).status(),
  ).toBe(200);
  expect(
    (await db.inventory.findUniqueOrThrow({ where: { variantId: variant.id } }))
      .quantity,
  ).toBe(8);
  expect(
    (
      await request.delete(`/api/store/admin/products/${p.id}`, { data: {} })
    ).status(),
  ).toBe(200);
  expect((await request.get(`/api/store/products/${slug}`)).status()).toBe(404);
  const c = {
    slug: `qa-category-${crypto.randomUUID()}`,
    name: "QA Collection",
    image: "/images/tote-gpm.jpg",
  };
  expect(
    (await request.post("/api/store/admin/categories", { data: c })).status(),
  ).toBe(200);
  expect(
    (
      await request.post("/api/store/admin/categories", {
        data: { ...c, name: "QA Edited Collection" },
      })
    ).status(),
  ).toBe(200);
  expect(
    (await db.category.findUniqueOrThrow({ where: { slug: c.slug } })).name,
  ).toBe("QA Edited Collection");
  r = await request.post("/api/store/admin/discounts", {
    data: {
      code: `QA_${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      percent: 12,
      minimum: 5000,
      maxUses: 3,
    },
  });
  expect(r.status()).toBe(201);
  const d = await r.json();
  expect(
    (
      await request.patch(`/api/store/admin/discounts/${d.id}`, {
        data: { active: false },
      })
    ).status(),
  ).toBe(200);
  expect(
    (await db.discount.findUniqueOrThrow({ where: { id: d.id } })).active,
  ).toBe(false);
  expect(
    (
      await request.post("/api/store/admin/banners", {
        data: {
          title: "QA editorial title",
          text: "QA editorial description",
          href: "/shop?category=travel-bags",
          active: true,
        },
      })
    ).status(),
  ).toBe(200);
  expect(
    (await (await request.get("/api/store/banners")).json())[0].title,
  ).toBe("QA editorial title");
  const legal = {
    approved: true,
    privacy: "QA reviewed privacy content long enough.",
    terms: "QA reviewed terms content long enough.",
    cookies: "QA reviewed cookie content long enough.",
  };
  expect(
    (await request.put("/api/store/admin/legal", { data: legal })).status(),
  ).toBe(200);
  expect((await (await request.get("/api/store/legal")).json()).privacy).toBe(
    legal.privacy,
  );
  const m = await db.contactMessage.findFirst();
  if (m) {
    expect(
      (
        await request.patch(`/api/store/admin/messages/${m.id}`, {
          data: { resolved: true },
        })
      ).status(),
    ).toBe(200);
    expect(
      (await db.contactMessage.findUniqueOrThrow({ where: { id: m.id } }))
        .resolved,
    ).toBe(true);
  }
});
test("API-13 webhook signatures, amount mismatch, duplicate success and expiry restoration", async ({
  request,
}) => {
  expect(
    (
      await request.post("/api/store/payments/webhook", { data: { id: "bad" } })
    ).status(),
  ).toBe(400);
  const p = await product(request),
    v = p.variants[0];
  await add(request, v.id);
  const r = await checkout(request, { payment: "card" });
  expect(r.status()).toBe(201);
  const order = (await r.json()).order;
  const pay = await db.payment.findUniqueOrThrow({
    where: { orderId: order.id },
  });
  const session = (
    await (await fetch(`${services}/__qa/state`)).json()
  ).payments.find((s: any) => s.id === pay.reference);
  expect(
    (
      await signed(request, "checkout.session.completed", {
        ...session,
        amount_total: 1,
        payment_status: "paid",
      })
    ).status(),
  ).toBe(400);
  const evt = `evt_${crypto.randomUUID()}`;
  for (let n = 0; n < 2; n++)
    expect(
      (
        await signed(
          request,
          "checkout.session.completed",
          { ...session, payment_status: "paid" },
          evt,
        )
      ).status(),
    ).toBe(200);
  expect(
    (await db.order.findUniqueOrThrow({ where: { id: order.id } })).status,
  ).toBe("PLACED");
});
test("API-14 injection, CSRF, sensitive responses and quantity validation", async ({
  request,
}) => {
  const r = await request.get(
    "/api/store/products?q=" +
      encodeURIComponent("' OR 1=1 -- <script>alert(1)</script>"),
  );
  expect(r.status()).toBe(200);
  expect((await r.json()).products).toHaveLength(0);
  expect(
    (
      await request.post("/api/store/cart", {
        data: {},
        headers: { origin: "https://evil.example" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/store/cart", {
        data: {},
        headers: { "sec-fetch-site": "cross-site" },
      })
    ).status(),
  ).toBe(403);
  const config = await (await request.get("/api/store/config")).text();
  expect(config).not.toMatch(/sk_test_|whsec_|qa-private|service_role/);
  for (const path of [
    "/account",
    "/account/orders",
    "/account/profile",
    "/account/addresses",
    "/wishlist",
    "/admin",
  ])
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(
      307,
    );
});
test("API-15 pending failure/expiry restores inventory, coupon and bag exactly once", async ({
  request,
}) => {
  for (const type of [
    "checkout.session.expired",
    "checkout.session.async_payment_failed",
  ]) {
    const p = await product(request),
      v = p.variants[0];
    const cart = await (await request.get("/api/store/cart")).json();
    for (const i of cart.items)
      await request.patch("/api/store/cart", {
        data: { variantId: i.variantId, quantity: 0 },
      });
    const before = (
      await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } })
    ).quantity;
    const uses = (
      await db.discount.findUniqueOrThrow({ where: { code: "FIRSTJOURNEY" } })
    ).uses;
    await add(request, v.id);
    const r = await checkout(request, {
      payment: "card",
      coupon: "FIRSTJOURNEY",
    });
    expect(r.status()).toBe(201);
    const o = (await r.json()).order;
    const payment = await db.payment.findUniqueOrThrow({
      where: { orderId: o.id },
    });
    const s = (
      await (await fetch(`${services}/__qa/state`)).json()
    ).payments.find((s: any) => s.id === payment.reference);
    for (let n = 0; n < 2; n++)
      expect(
        (await signed(request, type, s, `evt_${type}_${o.id}`)).status(),
      ).toBe(200);
    expect(
      (await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
        .quantity,
    ).toBe(before);
    expect(
      (await db.discount.findUniqueOrThrow({ where: { code: "FIRSTJOURNEY" } }))
        .uses,
    ).toBe(uses);
    expect(
      (await db.payment.findUniqueOrThrow({ where: { orderId: o.id } })).status,
    ).toBe("FAILED");
    expect(
      (await (await request.get("/api/store/cart")).json()).items[0].quantity,
    ).toBe(1);
  }
});
test("API-16 pending card refund completes only on a matching provider confirmation", async ({
  request,
}) => {
  const p = await product(request);
  await add(request, p.variants[0].id);
  const o = (await (await checkout(request, { payment: "card" })).json()).order;
  const payment = await db.payment.findUniqueOrThrow({
    where: { orderId: o.id },
  });
  const session = (
    await (await fetch(`${services}/__qa/state`)).json()
  ).payments.find((s: any) => s.id === payment.reference);
  await signed(request, "checkout.session.completed", {
    ...session,
    payment_status: "paid",
  });
  await login(request, "admin@example.test");
  await control({ refundStatus: "pending" });
  try {
    expect(
      (
        await request.patch(`/api/store/admin/orders/${o.id}`, {
          data: { status: "REFUNDED" },
        })
      ).status(),
    ).toBe(202);
    const pending = await db.payment.findUniqueOrThrow({
      where: { orderId: o.id },
    });
    const refund = {
      id: pending.refundReference,
      metadata: { orderId: o.id },
      amount: o.total,
      currency: o.currency.toLowerCase(),
      status: "succeeded",
    };
    for (let n = 0; n < 2; n++)
      expect(
        (
          await signed(request, "refund.updated", refund, `evt_refund_${o.id}`)
        ).status(),
      ).toBe(200);
    expect(
      (await db.order.findUniqueOrThrow({ where: { id: o.id } })).status,
    ).toBe("REFUNDED");
    expect(
      (await db.payment.findUniqueOrThrow({ where: { orderId: o.id } })).status,
    ).toBe("REFUNDED");
    expect(
      (
        await signed(request, "refund.updated", {
          ...refund,
          id: "wrong-refund",
        })
      ).status(),
    ).toBe(400);
  } finally {
    await control({ refundStatus: "succeeded" });
  }
});
test("API-17 server upload validates decoding, MIME, size and credentials without accepting active content", async ({
  request,
}) => {
  await login(request, "admin@example.test");
  for (const [name, mimeType, buffer] of [
    ["bad.svg", "image/svg+xml", Buffer.from('<svg onload="alert(1)"/>')],
    ["bad.jpg", "image/jpeg", Buffer.from([255, 216, 255])],
    ["bad.png", "image/jpeg", Buffer.from("not an image")],
  ] as [string, string, Buffer][]) {
    expect(
      (
        await request.post("/api/store/admin/upload", {
          multipart: { file: { name, mimeType, buffer } },
        })
      ).status(),
    ).toBe(400);
  }
  expect(
    (
      await request.post("/api/store/admin/upload", {
        multipart: {
          file: {
            name: "big.jpg",
            mimeType: "image/jpeg",
            buffer: Buffer.alloc(8 * 1024 * 1024 + 1),
          },
        },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/store/contact", {
        data: { message: "x".repeat(160000) },
      })
    ).status(),
  ).toBe(413);
});

test("personal delivery allows dispatch and direct delivery without tracking", async ({
  request,
  playwright,
}) => {
  const admin = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3100",
  });
  try {
    await login(admin, "admin@example.test");
    const item = await product(request);
    const variantId = item.variants[0].id;
    await db.inventory.upsert({
      where: { variantId },
      create: { variantId, quantity: 10 },
      update: { quantity: 10 },
    });
    for (const statuses of [
      ["SHIPPED", "DELIVERED"],
      ["PROCESSING", "DELIVERED"],
      ["DELIVERED"],
    ]) {
      const added = await add(request, variantId);
      expect(added.ok(), await added.text()).toBe(true);
      const response = await checkout(request);
      expect(response.status(), await response.text()).toBe(201);
      const { order } = await response.json();
      expect(order.status).toBe("PLACED");
      for (const status of statuses) {
        const updated = await admin.patch(`/api/store/admin/orders/${order.id}`, {
          data: { status, tracking: "" },
        });
        expect(updated.ok(), await updated.text()).toBe(true);
      }
      const saved = await db.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { payment: true },
      });
      expect(saved.status).toBe("DELIVERED");
      expect(saved.tracking).toBeNull();
      expect(saved.payment?.status).toBe("PAID");
    }
  } finally {
    await admin.dispose();
  }
});
