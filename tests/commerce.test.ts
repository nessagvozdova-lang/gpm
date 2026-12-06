import test from "node:test";
import assert from "node:assert/strict";
import { quote, currencyRate } from "../src/lib/commerce";
import { checkoutSchema } from "../src/lib/validation";
import { isExpressCity } from "../src/lib/store-config";
import { safeNext } from "../src/lib/supabase/config";
test("money uses integer minor units, discount and delivery boundaries", () => {
  assert.deepEqual(quote(79999, "standard", 10), {
    subtotal: 79999,
    shipping: 10000,
    discount: 8000,
    total: 81999,
  });
  assert.equal(quote(80000, "standard", 10).shipping, 0);
  assert.equal(quote(80000, "express").shipping, 10000);
  assert.equal(quote(199999, "express").shipping, 10000);
  assert.equal(quote(200000, "express", 10).shipping, 0);
  const q = quote(12900, "standard", 10, "MDL");
  assert.equal(q.total, q.subtotal + q.shipping - q.discount);
  assert.equal(q.subtotal, Math.round(12900 * currencyRate("MDL")));
});
test("express delivery accepts Chișinău aliases and rejects other cities", () => {
  for (const city of [
    " Chișinău ",
    "Chisinau",
    "Кишинёв",
    "mun. Chişinău",
    "Kishinev",
  ])
    assert.ok(isExpressCity(city), city);
  for (const city of ["", "Bălți", "București", "Chișinău suburb"])
    assert.equal(isExpressCity(city), false, city);
});
test("checkout rejects unknown destinations and invalid inputs", () => {
  assert.throws(() =>
    checkoutSchema.parse({
      email: "broken",
      address: { country: "XX" },
      delivery: "free",
      payment: "raw-card",
      currency: "USD",
      idempotencyKey: "a",
    }),
  );
});
test("auth redirects cannot escape the application", () => {
  assert.equal(safeNext("//evil.example"), "/account");
  assert.equal(safeNext("/\\evil.example"), "/account");
  assert.equal(safeNext("https://evil.example"), "/account");
  assert.equal(safeNext("/\t/evil.example"), "/account");
  assert.equal(safeNext("/account/orders?page=2"), "/account/orders?page=2");
});
