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
} from "../helpers";
import { createHmac } from "node:crypto";
async function event(
  request: any,
  type: string,
  session: Record<string, unknown>,
) {
  const raw = JSON.stringify({
      id: `evt_${crypto.randomUUID()}`,
      type,
      data: { object: session },
    }),
    t = Math.floor(Date.now() / 1000),
    signature = createHmac("sha256", "whsec_qa_local_only")
      .update(`${t}.${raw}`)
      .digest("hex");
  return request.post("/api/store/payments/webhook", {
    data: raw,
    headers: {
      "content-type": "application/json",
      "stripe-signature": `t=${t},v1=${signature}`,
    },
  });
}
test("REG-001 invalid decimal pagination returns validation error, not server failure", async ({
  request,
}) => {
  expect((await request.get("/api/store/products?page=1.5")).status()).toBe(
    400,
  );
});
test("REG-002 zero price ceiling returns no positive priced products", async ({
  request,
}) => {
  const r = await request.get("/api/store/products?max=0");
  expect((await r.json()).total).toBe(0);
});
test("REG-003 admin editing colour and size persists the submitted values", async ({
  request,
}) => {
  await login(request, "admin@example.test");
  const p = await product(request),
    v = p.variants[0];
  const values = {
    ...p,
    categoryId: p.categoryId,
    image: p.images[0].url,
    color: "QA Burgundy",
    hex: "#800020",
    size: "QA Large",
    stock: v.inventory.quantity,
  };
  const r = await request.patch(`/api/store/admin/products/${p.id}`, {
    data: values,
  });
  expect(r.status()).toBe(200);
  const after = await product(request);
  expect(after.variants[0].color).toBe("QA Burgundy");
  expect(after.variants[0].size).toBe("QA Large");
});
test("REG-004 mismatched Stripe session cannot mark an order paid", async ({
  request,
}) => {
  const p = await product(request);
  await add(request, p.variants[0].id);
  const r = await checkout(request, { payment: "card" });
  expect(r.status(), await r.text()).toBe(201);
  const { order } = await r.json();
  const bad = await event(request, "checkout.session.completed", {
    id: "cs_test_wrong_session",
    metadata: { orderId: order.id },
    amount_total: order.total,
    currency: order.currency.toLowerCase(),
    payment_status: "paid",
  });
  expect(bad.status()).toBe(400);
  expect(
    (await db.payment.findUniqueOrThrow({ where: { orderId: order.id } }))
      .status,
  ).toBe("PENDING");
});
test("REG-005 late failure cannot cancel a paid order or restore its stock", async ({
  request,
}) => {
  const p = await product(request),
    v = p.variants[0];
  await add(request, v.id);
  const r = await checkout(request, { payment: "card" });
  expect(r.status()).toBe(201);
  const { order } = await r.json();
  const pay = await db.payment.findUniqueOrThrow({
    where: { orderId: order.id },
  });
  const s = (
    await (await fetch(`${services}/__qa/state`)).json()
  ).payments.find((s: any) => s.id === pay.reference);
  expect(
    (
      await event(request, "checkout.session.completed", {
        ...s,
        status: "complete",
        payment_status: "paid",
      })
    ).status(),
  ).toBe(200);
  const remaining = (
    await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } })
  ).quantity;
  await event(request, "checkout.session.async_payment_failed", s);
  expect(
    (await db.order.findUniqueOrThrow({ where: { id: order.id } })).status,
  ).toBe("PLACED");
  expect(
    (await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantity,
  ).toBe(remaining);
});
test("REG-006 provider failure keeps a retryable bag", async ({ request }) => {
  const p = await product(request);
  await add(request, p.variants[0].id);
  await control({ failNextPayment: true });
  expect((await checkout(request, { payment: "card" })).status()).toBe(503);
  const cart = await (await request.get("/api/store/cart")).json();
  expect(cart.items.length).toBeGreaterThan(0);
});
