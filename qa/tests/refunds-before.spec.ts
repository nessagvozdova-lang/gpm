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
test("REG-009 pending refund must not be recorded as refunded", async ({
  request,
}) => {
  const p = await product(request);
  await add(request, p.variants[0].id);
  const r = await checkout(request, { payment: "card" });
  const o = (await r.json()).order;
  const payment = await db.payment.findUniqueOrThrow({
    where: { orderId: o.id },
  });
  const state = await (await fetch(`${services}/__qa/state`)).json();
  const session = state.payments.find((s: any) => s.id === payment.reference);
  const raw = JSON.stringify({
      id: `evt_${crypto.randomUUID()}`,
      type: "checkout.session.completed",
      data: { object: { ...session, payment_status: "paid" } },
    }),
    t = Math.floor(Date.now() / 1000);
  expect(
    (
      await request.post("/api/store/payments/webhook", {
        data: raw,
        headers: {
          "stripe-signature": `t=${t},v1=${createHmac("sha256", "whsec_qa_local_only").update(`${t}.${raw}`).digest("hex")}`,
        },
      })
    ).status(),
  ).toBe(200);
  await login(request, "admin@example.test");
  await control({ refundStatus: "pending" });
  const refund = await request.patch(`/api/store/admin/orders/${o.id}`, {
    data: { status: "REFUNDED" },
  });
  expect(refund.status()).toBe(202);
  expect(
    (await db.payment.findUniqueOrThrow({ where: { orderId: o.id } })).status,
  ).toBe("REFUND_PENDING");
  expect(
    (await db.order.findUniqueOrThrow({ where: { id: o.id } })).status,
  ).not.toBe("REFUNDED");
  await control({ refundStatus: "succeeded" });
});
test("REG-010 concurrent adds accumulate duplicate quantities without losing a click", async ({
  request,
}) => {
  const p = await product(request),
    v = p.variants[0];
  await request.get("/api/store/cart");
  await Promise.all([add(request, v.id), add(request, v.id)]);
  const cart = await (await request.get("/api/store/cart")).json();
  expect(cart.items[0].quantity).toBe(2);
});
