import { test, expect, product, login, add, checkout } from "../helpers";
test("REG-011 MDL order subtotal equals the sum of stored rounded unit prices", async ({
  request,
}) => {
  await login(request, "admin@example.test");
  const p = await product(request);
  const r = await request.post("/api/store/admin/products", {
    data: {
      name: "QA rounding piece",
      slug: `qa-rounding-${crypto.randomUUID()}`,
      description: "A synthetic product used for currency rounding regression.",
      price: 9999,
      comparePrice: null,
      material: "Canvas",
      dimensions: "20 cm",
      categoryId: p.categoryId,
      image: "/images/handbag-gpm.jpg",
      color: "Cognac",
      hex: "#9e6139",
      size: "One size",
      stock: 5,
    },
  });
  expect(r.status()).toBe(201);
  const created = await r.json();
  try {
    const item = await product(request, created.slug);
    await add(request, item.variants[0].id, 2);
    const order = (await (await checkout(request, { currency: "MDL" })).json())
      .order;
    const details = await (
      await request.get(`/api/store/orders/${order.id}`)
    ).json();
    expect(order.subtotal).toBe(
      details.items.reduce((s: number, i: any) => s + i.price * i.quantity, 0),
    );
  } finally {
    await request.delete(`/api/store/admin/products/${created.id}`, {
      data: {},
    });
  }
});
